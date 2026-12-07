"""Print the ESP32's serial output. Read-only, so it works under `concurrently`
(unlike `pio device monitor`, which needs an interactive terminal).

Usage:
  python serial_log.py                 # just print (npm run dev)
  python serial_log.py --bridge        # print + forward readings (npm run dev:cable)
  python serial_log.py --port /dev/cu.usbserial-XXXX --baud 115200

With no --port, picks the first USB serial device. Reconnects if the board
resets or is unplugged.
"""

import argparse
import os
import shutil
import subprocess
import sys
import time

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


def find_mosquitto_pub():
    path = shutil.which("mosquitto_pub")
    if path:
        return path
    for p in ("/opt/homebrew/bin/mosquitto_pub", "/usr/local/bin/mosquitto_pub"):
        if os.path.exists(p):
            return p
    sys.exit("bridge: mosquitto_pub not found (brew install mosquitto)")


def forward_line(line, mosquitto_pub, host):
    if not line.startswith(TELEMETRY_PREFIX):
        return
    try:
        _, pot_id, payload = line.split(" ", 2)
    except ValueError:
        print(f"\nbridge: couldn't parse: {line}", flush=True)
        return
    topic = f"pots/{pot_id}/telemetry"
    result = subprocess.run(
        [mosquitto_pub, "-h", host, "-t", topic, "-m", payload],
        capture_output=True,
        text=True,
    )
    if result.returncode == 0:
        print(f"bridge: -> {topic}", flush=True)
    else:
        print(f"bridge: publish failed: {result.stderr.strip()}", flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", help="serial port (default: auto-detect)")
    ap.add_argument("--baud", type=int, default=115200)
    ap.add_argument("--bridge", action="store_true",
                    help="cable mode: forward TELEMETRY lines to MQTT")
    ap.add_argument("--host", default="localhost", help="MQTT broker host")
    args = ap.parse_args()

    mosquitto_pub = find_mosquitto_pub() if args.bridge else None
    if args.bridge:
        print(f"bridge: on, forwarding readings to {args.host}:1883", flush=True)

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
                line_buf = ""
                while True:
                    # print whatever arrived, even without a newline yet
                    # (e.g. the "connecting...." dots)
                    chunk = ser.read(ser.in_waiting or 1)
                    if not chunk:
                        continue
                    text = chunk.decode("utf-8", "replace")
                    sys.stdout.write(text)
                    sys.stdout.flush()

                    # cable mode only: collect full lines and forward readings
                    if mosquitto_pub:
                        line_buf += text
                        while "\n" in line_buf:
                            line, line_buf = line_buf.split("\n", 1)
                            forward_line(line.strip(), mosquitto_pub, args.host)
        except serial.SerialException:
            print("serial: disconnected, retrying...", flush=True)
            time.sleep(1)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
