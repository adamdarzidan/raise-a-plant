// EE-250 Digital Pot — voice
// Sends each finished recording to the server and plays the spoken reply,
// keeps the conversation going when the plant asks something back, and plays
// the lines of plant-to-plant chats. Runs in its own task because the server
// round trip takes a few seconds and loop() must keep going.
//
// Written with help from Claude (Anthropic) — acknowledged per course AI-use
// policy.

#include <Arduino.h>

#include "lcd.h"
#include "mic.h"
#include "mqtt_client.h"
#include "speaker.h"
#include "voice.h"

// After the plant asks something, how long the mic waits for you to answer.
const int FOLLOW_UP_WAIT_MS = 6000;

static volatile bool busy = false;
static volatile bool speaking = false;
static volatile bool stopOwn = false;    // button: stop whatever is playing
static volatile bool stopRemote = false; // server: stop the chat line
bool voiceIsBusy() { return busy; }
bool voiceIsSpeaking() { return speaking; }
void voiceInterrupt() { stopOwn = stopRemote = true; }

// The plant asked something back: open the mic again for the answer.
static void listenForAnswer() {
  Serial.println("voice: plant is waiting for your answer...");
  micStartRecording(FOLLOW_UP_WAIT_MS);
  lcdListening();
  potEvent("listening");
}

#ifdef USE_CABLE
// =============================== CABLE MODE =================================
// Recording -> USB as one text line:  VOICE <potId> <WAV as base64>
// Replies and chat lines come back from the bridge as a binary packet:
//   "PCM3"
//   + 1 byte flags (bit 0: plant wants an answer, reopen the mic)
//   + 1 byte length + emotion name (which face to show, e.g. "angry")
//   + 1 byte length + line id (chat lines only; empty for replies to you)
//   + 4-byte length (little-endian) + raw 16 kHz 16-bit mono samples
//   + 4-byte checksum (sum of all sample bytes), to catch garbled bytes
// Length 0 means the server failed and there's nothing to play.
// The bridge can also send "STOP" after a packet to cut a chat line short.
#include <mbedtls/base64.h>

void voicePlayRemote(const char *, const char *, const char *, bool) {} // via USB instead
void voiceStopRemote() { stopRemote = true; }

static void sendOverSerial() {
  size_t wavLen;
  uint8_t *wav = micBuildWav(&wavLen);
  if (!wav) {
    Serial.println("voice: out of memory for WAV");
    return;
  }

  // base64 turns the binary audio into plain text that's safe on a serial line
  size_t b64Len = 0;
  mbedtls_base64_encode(nullptr, 0, &b64Len, wav, wavLen); // just asks the size

  char prefix[32];
  int p = snprintf(prefix, sizeof prefix, "\nVOICE %s ", POT_ID);
  char *line = (char *)ps_malloc(p + b64Len + 1);
  if (!line) {
    free(wav);
    Serial.println("voice: out of memory for base64");
    return;
  }
  memcpy(line, prefix, p);
  size_t written = 0;
  mbedtls_base64_encode((unsigned char *)line + p, b64Len, &written, wav, wavLen);
  free(wav);
  line[p + written] = '\n';

  // one write call, so other tasks' prints can't land in the middle of it
  Serial.write((uint8_t *)line, p + written + 1);
  free(line);
}

const uint32_t REPLY_RATE = 16000;
const unsigned long REPLY_WAIT_MS = 90000; // whisper + Claude + speech, worst case
const unsigned long BYTE_GAP_MS = 2000;    // mid-packet silence this long = give up
const uint32_t MAX_REPLY_BYTES = 2 * 1024 * 1024; // ~65 s of audio

// Reads exactly len bytes, or returns false if the line goes quiet.
static bool readExact(uint8_t *dst, size_t len) {
  size_t got = 0;
  unsigned long last = millis();
  while (got < len) {
    int avail = Serial.available();
    if (avail > 0) {
      got += Serial.read(dst + got, min((size_t)avail, len - got));
      last = millis();
    } else if (millis() - last > BYTE_GAP_MS) {
      return false;
    } else {
      vTaskDelay(1);
    }
  }
  return true;
}

static bool readString(char *dst, size_t size) {
  uint8_t n;
  if (!readExact(&n, 1) || n >= size || !readExact((uint8_t *)dst, n))
    return false;
  dst[n] = '\0';
  return true;
}

struct Reply {
  bool listen;      // plant wants an answer
  char emotion[32];
  char id[24];      // set for chat lines
};
enum PlayResult { NOTHING, PLAYED, INTERRUPTED };

// Waits up to waitMs for a packet and plays it WHILE it's still arriving:
// the cable delivers audio faster than it plays, so after a short head start
// the speaker never runs out.
static PlayResult receiveAndPlay(unsigned long waitMs, Reply &r) {
  const char MAGIC[] = "PCM3";
  int matched = 0;
  unsigned long start = millis();
  while (matched < 4) { // scan for the start marker
    if (millis() - start > waitMs)
      return NOTHING;
    int c = Serial.read();
    if (c < 0) {
      vTaskDelay(pdMS_TO_TICKS(5));
      continue;
    }
    matched = (c == MAGIC[matched]) ? matched + 1 : (c == 'P' ? 1 : 0);
  }

  uint8_t flags;
  uint32_t len;
  if (!readExact(&flags, 1) || !readString(r.emotion, sizeof r.emotion) ||
      !readString(r.id, sizeof r.id) || !readExact((uint8_t *)&len, 4)) {
    Serial.println("voice: reply header garbled");
    return NOTHING;
  }
  r.listen = flags & 1;
  if (len == 0 || len > MAX_REPLY_BYTES) {
    Serial.println("voice: no audio in reply");
    return NOTHING;
  }
  uint8_t *buf = (uint8_t *)ps_malloc(len);
  if (!buf || !speakerBeginPcm(REPLY_RATE)) {
    Serial.println("voice: can't play reply (memory or speaker)");
    free(buf);
    return NOTHING;
  }
  Serial.printf("voice: playing %.1f s %s, feeling %s\n", (float)len / (REPLY_RATE * 2),
                r.id[0] ? "chat line" : "reply", r.emotion);

  const float PLAY_RATE = REPLY_RATE * 2;           // bytes of audio played per second
  const size_t MIN_HEAD_START = REPLY_RATE * 2 / 2; // always buffer at least 500 ms
  const size_t STEP = 256 * 2;                      // play 16 ms at a time (bytes)
  size_t got = 0, played = 0;                       // bytes received / bytes played
  unsigned long last = millis(), firstByte = 0;
  bool started = false, haveChecksum = false;
  uint32_t expected = 0;
  int stopMatched = 0; // "STOP" sent after the packet
  bool interrupted = false;
  bool dry = false; // ran out of audio mid-line (faded out, waiting for more)
  unsigned long lastWrite = 0;
  stopOwn = false;
  stopRemote = false;
  speaking = true;

  // While playing, outrank loop() (eyes, sensors) on this core so the speaker
  // never waits on them. The task still sleeps whenever it has nothing to do.
  UBaseType_t oldPriority = uxTaskPriorityGet(nullptr);
  vTaskPrioritySet(nullptr, 5);

  while (played < len) {
    // stop: the button (always), or the server (chat lines only)
    if (stopOwn || (r.id[0] && stopRemote)) {
      interrupted = true;
      break;
    }

    // 1. grab whatever has arrived (never blocks)
    int avail = Serial.available();
    if (avail > 0 && got < len) {
      if (got == 0)
        firstByte = millis();
      got += Serial.read(buf + got, min((size_t)avail, (size_t)len - got));
      last = millis();
      if (got == len) // all here: the checksum comes right after
        haveChecksum = readExact((uint8_t *)&expected, 4);
    } else if (got < len && millis() - last > BYTE_GAP_MS) {
      Serial.println("voice: reply cut off");
      break;
    } else if (avail > 0) { // after the packet: watch for "STOP"
      int c = Serial.read();
      stopMatched = (c == "STOP"[stopMatched]) ? stopMatched + 1 : (c == 'S' ? 1 : 0);
      if (stopMatched == 4 && r.id[0])
        stopRemote = true;
    }

    // 2. play a small piece if we're far enough ahead
    size_t ready = (got - played) & ~(size_t)1; // whole samples only
    // Start once the audio already here will last until the rest arrives,
    // judged from how fast it's actually coming in (plus 60% margin, so it
    // doesn't run dry halfway: every gap would be a click).
    if (!started) {
      float secs = (millis() - firstByte) / 1000.0f;
      float inRate = secs > 0.05f ? got / secs : 0; // bytes/s measured so far
      bool enoughBuffered = got >= MIN_HEAD_START && inRate > 0 &&
                            (len - got) / inRate * 1.6f <= got / PLAY_RATE;
      if (got >= len || enoughBuffered) {
        started = true;
        lcdSpeaking(r.emotion); // the face switches to Claude's emotion
      }
    }
    size_t want = min(STEP, (size_t)len - played);
    if (started && ready >= want) {
      // how loud is this piece? opens the mouth to match
      const int16_t *piece = (const int16_t *)(buf + played);
      uint32_t sum = 0;
      for (size_t i = 0; i < want / 2; i++)
        sum += abs(piece[i]);
      lcdTalkLevel(min<uint32_t>(255, sum / (want / 2) / 12));
      speakerWritePcm(piece, want / 2);
      played += want;
      dry = false;
      lastWrite = millis();
    } else if (started && !dry && got < len && millis() - lastWrite > 60) {
      // the speaker holds ~90 ms; if nothing new for 60 ms it's about to run
      // dry: fade out smoothly rather than cut to silence
      speakerPausePcm();
      dry = true;
    } else if (avail <= 0) {
      vTaskDelay(1);
    }
  }

  speakerEndPcm();
  vTaskPrioritySet(nullptr, oldPriority);
  speaking = false;

  if (!interrupted && played >= len && haveChecksum) {
    uint32_t actual = 0;
    for (size_t i = 0; i < len; i++)
      actual += buf[i];
    if (expected != actual)
      Serial.println("voice: reply audio was CORRUPTED on the cable (that's the static)");
  }
  free(buf);
  if (interrupted)
    Serial.println("voice: stopped talking");
  return interrupted ? INTERRUPTED : PLAYED;
}

static void voiceTask(void *) {
  for (;;) {
    if (micHasRecording()) { // ---- you said something ----
      busy = true;
      size_t n;
      micGetRecording(&n);
      Serial.printf("voice: sending %.1f s over USB...\n", (float)n / MIC_SAMPLE_RATE);
      while (Serial.available()) // drop anything stale before the reply
        Serial.read();
      sendOverSerial();
      micClearRecording();
      lcdThinking();

      Reply r;
      PlayResult res = receiveAndPlay(REPLY_WAIT_MS, r);
      busy = false;
      if (res == PLAYED && r.listen) {
        listenForAnswer();
      } else if (res == PLAYED) {
        lcdDoneSpeaking(); // back to the normal face after a moment
      } else if (res == INTERRUPTED) {
        lcdIdle();
      } else {
        lcdIdle();
        lcdPreviewEmotion("confused", 2000);
      }
    } else if (!micIsRecording() && Serial.available()) { // ---- a chat line ----
      busy = true;
      Reply r;
      PlayResult res = receiveAndPlay(300, r);
      busy = false;
      if (res != NOTHING) {
        if (r.id[0])
          potEvent(res == PLAYED ? "done" : "interrupted", r.id);
        if (res == PLAYED && r.listen)
          listenForAnswer();
        else if (res == PLAYED)
          lcdDoneSpeaking();
        else
          lcdIdle();
      }
    }
    vTaskDelay(pdMS_TO_TICKS(20));
  }
}

#else
// =============================== WI-FI MODE =================================
#include <ArduinoJson.h>
#include <HTTPClient.h>
#include <WiFi.h>

const uint16_t SERVER_PORT = 4000;

// a chat line waiting to be played (set from MQTT in loop(), taken here)
static portMUX_TYPE remoteLock = portMUX_INITIALIZER_UNLOCKED;
static bool remotePending = false, remoteListen = false;
static char remotePath[128], remoteEmotion[32], remoteId[24];

void voiceStopRemote() {
  stopRemote = true;
  portENTER_CRITICAL(&remoteLock);
  remotePending = false; // a line that hadn't started yet: skip it
  portEXIT_CRITICAL(&remoteLock);
}

void voicePlayRemote(const char *path, const char *emotion, const char *id, bool listen) {
  if (busy || micIsRecording()) { // talking with a human: not now
    potEvent("busy", id);
    return;
  }
  portENTER_CRITICAL(&remoteLock);
  strlcpy(remotePath, path, sizeof remotePath);
  strlcpy(remoteEmotion, emotion, sizeof remoteEmotion);
  strlcpy(remoteId, id, sizeof remoteId);
  remoteListen = listen;
  remotePending = true;
  portEXIT_CRITICAL(&remoteLock);
}

// Streams audio from the server; returns false if it was stopped early.
static bool playFromServer(const char *path, const char *emotion, bool isChatLine) {
  char url[192];
  snprintf(url, sizeof url, "http://%s:%u%s", MQTT_HOST, SERVER_PORT, path);
  stopOwn = false;
  stopRemote = false;
  speaking = true;
  speakerPlay(url);
  lcdSpeaking(emotion); // the face switches to Claude's emotion
  bool stopped = false;
  while (speakerIsPlaying()) { // (the mouth flaps on its own meanwhile)
    if (stopOwn || (isChatLine && stopRemote)) {
      speakerStop();
      stopped = true;
      break;
    }
    vTaskDelay(pdMS_TO_TICKS(30));
  }
  speaking = false;
  if (stopped)
    Serial.println("voice: stopped talking");
  return !stopped;
}

struct Answer {
  char audio[96];
  char emotion[32];
  bool listen;
};

// POSTs the recording; on success fills in what to play.
static bool askServer(Answer &a) {
  size_t wavLen;
  uint8_t *wav = micBuildWav(&wavLen);
  if (!wav) {
    Serial.println("voice: out of memory for WAV");
    return false;
  }

  char url[128];
  snprintf(url, sizeof url, "http://%s:%u/api/pots/%s/voice", MQTT_HOST, SERVER_PORT, POT_ID);

  HTTPClient http;
  http.begin(url);
  http.addHeader("Content-Type", "audio/wav");
  http.setTimeout(60000); // whisper + Claude + speech can take a while
  int code = http.POST(wav, wavLen);
  String body = http.getString();
  http.end();
  free(wav);

  if (code != 200) {
    Serial.printf("voice: server error %d: %s\n", code, body.c_str());
    return false;
  }
  JsonDocument doc;
  if (deserializeJson(doc, body)) {
    Serial.println("voice: bad reply from server");
    return false;
  }
  Serial.printf("voice: you said \"%s\"\n", doc["heard"] | "");
  Serial.printf("voice: plant says \"%s\" [%s]\n", doc["reply"] | "", doc["emotion"] | "neutral");
  strlcpy(a.audio, doc["audio"] | "", sizeof a.audio);
  strlcpy(a.emotion, doc["emotion"] | "neutral", sizeof a.emotion);
  a.listen = doc["listen"] | false;
  return a.audio[0] != '\0';
}

static void voiceTask(void *) {
  for (;;) {
    if (micHasRecording()) { // ---- you said something ----
      busy = true;
      size_t n;
      micGetRecording(&n);
      Serial.printf("voice: sending %.1f s to the server...\n", (float)n / MIC_SAMPLE_RATE);
      lcdThinking();
      Answer a;
      bool ok = WiFi.status() == WL_CONNECTED && askServer(a);
      micClearRecording(); // buffer was copied into the WAV, free it up

      bool finished = ok && playFromServer(a.audio, a.emotion, false);
      busy = false;
      if (finished && a.listen) {
        listenForAnswer();
      } else if (finished) {
        lcdDoneSpeaking();
      } else {
        if (!ok && WiFi.status() != WL_CONNECTED)
          Serial.println("voice: no Wi-Fi");
        lcdIdle();
        if (!ok)
          lcdPreviewEmotion("confused", 2000);
      }
    } else if (remotePending && !micIsRecording()) { // ---- a chat line ----
      char path[128], emotion[32], id[24];
      portENTER_CRITICAL(&remoteLock);
      memcpy(path, remotePath, sizeof path);
      memcpy(emotion, remoteEmotion, sizeof emotion);
      memcpy(id, remoteId, sizeof id);
      bool listen = remoteListen;
      remotePending = false;
      portEXIT_CRITICAL(&remoteLock);

      busy = true;
      bool finished = playFromServer(path, emotion, true);
      busy = false;
      potEvent(finished ? "done" : "interrupted", id);
      if (finished && listen)
        listenForAnswer();
      else if (finished)
        lcdDoneSpeaking();
      else
        lcdIdle();
    }
    vTaskDelay(pdMS_TO_TICKS(20));
  }
}
#endif

void voiceSetup() {
  xTaskCreatePinnedToCore(voiceTask, "voice", 8192, nullptr, 1, nullptr, 1);
}
