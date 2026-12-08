"""Print the ESP32's serial output. Read-only, so it works under `concurrently`
(unlike `pio device monitor`, which needs an interactive terminal).

Usage:
  python serial_log.py                 # just print (npm run dev)
  python serial_log.py --bridge        # print + forward readings and voice (npm run dev:cable)
  python serial_log.py --port /dev/cu.usbserial-XXXX --baud 115200

With no --port, picks the first USB serial device. Reconnects if the board
resets or is unplugged.
"""

import argparse
import base64
import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request

import serial
from serial.tools import list_ports


def find_port():
    for p in list_ports.comports():
        if "usbserial" in p.device or "usbmodem" in p.device:
            return p.device
    return None


# =============================================================================
# CABLE MODE BRIDGE (only active with --bridge, i.e. `npm run dev:cable`)
#
# In cable mode the firmware prints each reading as:
#     TELEMETRY pot1 {"temp":22.4,...}
# (see the CABLE MODE section in firmware/src/mqtt_client.cpp). This forwards
# those lines to the local broker on pots/<id>/telemetry, exactly where the
# ESP32 would publish over Wi-Fi, so the server doesn't need to change.
# =============================================================================
TELEMETRY_PREFIX = "TELEMETRY "


EVENT_PREFIX = "EVENT "  # e.g. EVENT pot-3fa21c {"type":"done","id":"ab12"}
cable_pots = set()  # pot ids seen on this cable (we relay their MQTT commands)


def find_mosquitto(tool="mosquitto_pub"):
    path = shutil.which(tool)
    if path:
        return path
    for p in (f"/opt/homebrew/bin/{tool}", f"/usr/local/bin/{tool}"):
        if os.path.exists(p):
            return p
    sys.exit(f"bridge: {tool} not found (brew install mosquitto)")


def forward_line(line, mosquitto_pub, host):
    if line.startswith(TELEMETRY_PREFIX):
        kind = "telemetry"
    elif line.startswith(EVENT_PREFIX):
        kind = "event"
    else:
        return
    try:
        _, pot_id, payload = line.split(" ", 2)
    except ValueError:
        print(f"\nbridge: couldn't parse: {line}", flush=True)
        return
    cable_pots.add(pot_id)
    topic = f"pots/{pot_id}/{kind}"
    result = subprocess.run(
        [mosquitto_pub, "-h", host, "-t", topic, "-m", payload],
        capture_output=True,
        text=True,
    )
    if result.returncode == 0:
        print(f"bridge: -> {topic}", flush=True)
    else:
        print(f"bridge: publish failed: {result.stderr.strip()}", flush=True)


# -----------------------------------------------------------------------------
# Voice (cable mode): the firmware sends each recording as one line:
#     VOICE pot1 <WAV as base64>
# (see firmware/src/voice.cpp). This posts it to the server, which runs
# whisper -> Claude -> text-to-speech, then sends the reply audio back down
# the cable as a binary packet:
#     b"PCM3" + 1 byte flags (bit 0: plant wants an answer, reopen the mic)
#     + 1-byte length + emotion name (e.g. b"angry", for the face)
#     + 1-byte length + line id (plant-to-plant chat lines; empty otherwise)
#     + 4-byte little-endian length + raw 16 kHz 16-bit mono samples
#     + 4-byte checksum (sum of the sample bytes), so the pot can spot corruption
# Chat lines arrive as MQTT commands on pots/<id>/cmd and are sent the same
# way; b"STOP" after a packet cuts a chat line short.
# The pot plays it on its own speaker. Length 0 = "nothing to play" (error),
# so the pot stops waiting.
# -----------------------------------------------------------------------------
VOICE_PREFIX = "VOICE "
REPLY_RATE = 16000  # must match REPLY_RATE in voice.cpp


def handle_voice(line, server, ser, play_on_mac):
    try:
        _, pot_id, b64 = line.split(" ", 2)
        wav = base64.b64decode(b64)
    except ValueError:
        print("bridge: voice line was garbled, skipping", flush=True)
        send_reply(ser, b"", "confused")
        return
    cable_pots.add(pot_id)
    # WAV is 16 kHz * 2 bytes = 32000 bytes per second, after a 44-byte header
    print(f"bridge: got {(len(wav) - 44) / 32000:.1f} s of audio, asking server...",
          flush=True)
    # off the main thread, so serial logging keeps going while we wait
    threading.Thread(target=ask_server, args=(pot_id, wav, server, ser, play_on_mac),
                     daemon=True).start()


serial_lock = threading.Lock()  # one packet at a time on the cable
current = {"ser": None}  # the open connection (changes if the board reconnects)


def send_reply(ser, pcm, emotion="neutral", listen=False, line_id=""):
    checksum = sum(pcm) & 0xFFFFFFFF
    emo = emotion.encode()[:31]
    lid = line_id.encode()[:23]
    packet = (b"PCM3" + bytes([1 if listen else 0]) + bytes([len(emo)]) + emo
              + bytes([len(lid)]) + lid + struct.pack("<I", len(pcm)) + pcm
              + struct.pack("<I", checksum))
    write_serial(ser, packet)


def write_serial(ser, data):
    try:
        with serial_lock:
            ser.write(data)
            ser.flush()
    except serial.SerialException:
        print("bridge: board disconnected before it could be sent", flush=True)


def mp3_to_pcm(mp3):
    # MP3 -> raw samples the ESP32 can play directly
    return subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-i", "pipe:0",
         "-f", "s16le", "-ac", "1", "-ar", str(REPLY_RATE), "pipe:1"],
        input=mp3, capture_output=True, check=True,
    ).stdout


# Commands the server sends to cable pots (plants chatting with each other):
#   {"play": "/audio/x.mp3", "emotion": "happy", "id": "ab12"}  -> play it
#     (+ "listen": true -> the pot reopens its mic afterwards)
#   {"stop": true}                                              -> cut it short
def relay_commands(server, host):
    sub = subprocess.Popen([find_mosquitto("mosquitto_sub"), "-h", host, "-v", "-t", "pots/+/cmd"],
                           stdout=subprocess.PIPE, text=True)
    try:
        for line in sub.stdout:
            try:
                topic, msg = line.strip().split(" ", 1)
                pot_id = topic.split("/")[1]
                cmd = json.loads(msg)
            except ValueError:
                continue
            if pot_id not in cable_pots:
                continue  # a Wi-Fi pot; it gets the command itself
            ser = current["ser"]
            if ser is None:
                continue
            if cmd.get("stop"):
                write_serial(ser, b"STOP")
            if cmd.get("play"):
                threading.Thread(target=play_chat_line, args=(ser, server, cmd), daemon=True).start()
    finally:
        sub.kill()


def play_chat_line(ser, server, cmd):
    try:
        with urllib.request.urlopen(f"{server}{cmd['play']}", timeout=30) as r:
            pcm = mp3_to_pcm(r.read())
        print(f"bridge: chat line ({len(pcm) / (REPLY_RATE * 2):.1f} s) -> pot", flush=True)
        send_reply(ser, pcm, cmd.get("emotion", "neutral"), bool(cmd.get("listen")), cmd.get("id", ""))
    except (OSError, subprocess.CalledProcessError) as e:
        print(f"bridge: couldn't fetch chat line: {e}", flush=True)


def ask_server(pot_id, wav, server, ser, play_on_mac):
    pcm = b""
    emotion = "confused"  # shown if something fails
    listen = False
    try:
        req = urllib.request.Request(
            f"{server}/api/pots/{pot_id}/voice",
            data=wav,
            headers={"Content-Type": "audio/wav"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=120) as r:
            res = json.load(r)
        print(f'bridge: you said  "{res.get("heard", "")}"', flush=True)
        emotion = res.get("emotion") or "neutral"
        listen = bool(res.get("listen"))
        print(f'bridge: plant says "{res.get("reply", "")}" [{emotion}]', flush=True)

        with urllib.request.urlopen(f"{server}{res['audio']}", timeout=30) as r:
            mp3 = r.read()

        if play_on_mac:
            with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as f:
                f.write(mp3)
            subprocess.run(["afplay", f.name])
            os.remove(f.name)
        else:
            pcm = mp3_to_pcm(mp3)
            print(f"bridge: sending {len(pcm) / (REPLY_RATE * 2):.1f} s of reply to the pot",
                  flush=True)
    except urllib.error.HTTPError as e:
        print(f"bridge: server error {e.code}: {e.read().decode(errors='replace')}",
              flush=True)
    except subprocess.CalledProcessError as e:
        print(f"bridge: ffmpeg failed: {e.stderr.decode(errors='replace')}", flush=True)
    except OSError as e:
        print(f"bridge: couldn't reach server at {server} ({e}). Is it running?",
              flush=True)
    finally:
        # always answer, even if empty, so the pot doesn't wait forever
        send_reply(ser, pcm, emotion, listen)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", help="serial port (default: auto-detect)")
    ap.add_argument("--baud", type=int, default=115200)
    ap.add_argument("--bridge", action="store_true",
                    help="cable mode: forward TELEMETRY lines to MQTT")
    ap.add_argument("--host", default="localhost", help="MQTT broker host")
    ap.add_argument("--server", default="http://localhost:4000",
                    help="API server for voice (cable mode)")
    ap.add_argument("--play-on-mac", action="store_true",
                    help="play voice replies on this computer instead of the pot")
    args = ap.parse_args()

    mosquitto_pub = find_mosquitto() if args.bridge else None
    if args.bridge:
        print(f"bridge: on, forwarding readings to {args.host}:1883", flush=True)
        threading.Thread(target=relay_commands, args=(args.server, args.host), daemon=True).start()

    waiting = False
    while True:
        port = args.port or find_port()
        if not port:
            if not waiting:
                print("serial: waiting for board...", flush=True)
                waiting = True
            time.sleep(1)
            continue
        try:
            ser = serial.Serial()
            ser.port, ser.baudrate, ser.timeout = port, args.baud, 1
            # keep DTR/RTS low, or the auto-reset circuit holds the ESP32 in reset
            ser.dtr = False
            ser.rts = False
            ser.open()
            with ser:
                print(f"serial: connected to {port} @ {args.baud}", flush=True)
                waiting = False
                current["ser"] = ser
                line_buf = ""
                while True:
                    # print whatever arrived, even without a newline yet
                    # (e.g. the "connecting...." dots)
                    chunk = ser.read(ser.in_waiting or 1)
                    if not chunk:
                        continue
                    text = chunk.decode("utf-8", "replace")

                    if not mosquitto_pub:
                        sys.stdout.write(text)
                        sys.stdout.flush()
                        continue

                    # cable mode: work line by line, so a voice line (hundreds
                    # of KB of base64) can be handled instead of printed
                    line_buf += text
                    while "\n" in line_buf:
                        line, line_buf = line_buf.split("\n", 1)
                        line = line.strip()
                        if line.startswith(VOICE_PREFIX):
                            handle_voice(line, args.server, ser, args.play_on_mac)
                        else:
                            print(line, flush=True)
                            forward_line(line, mosquitto_pub, args.host)
        except serial.SerialException:
            print("serial: disconnected, retrying...", flush=True)
            time.sleep(1)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
