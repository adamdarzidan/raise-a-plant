// EE-250 Digital Pot — speaker
// Drives a MAX98357A amp on I2S port 0 (the mic is on port 1).
//   Wi-Fi mode: streams replies from a URL with ESP32-audioI2S. That library
//     needs audio.loop() called constantly, so it gets its own task.
//   Cable mode: plays raw samples that arrive over USB (speakerPlayPcm).
//
// Written with help from Claude (Anthropic) — acknowledged per course AI-use
// policy.

#include <ESP_I2S.h>

#include "speaker.h"

// SPK_VOLUME (0-21) as a multiplier. Squared, because ears hear loudness on a
// curve: half the setting sounds about half as loud, not barely quieter.
static float volumeGain() {
  float v = SPK_VOLUME / 21.0f;
  return v * v;
}

// Two short beeps made right here (no Wi-Fi, no files): if you hear them, the
// amp and speaker wiring is good. `out` must be running at 16 kHz 16-bit stereo.
static void playChime(I2SClass &out) {
  const int RATE = 16000;
  const float notes[] = {660, 880}; // Hz: a rising "ding-ding"
  const int noteLen = RATE / 5;     // 200 ms each
  const int fade = RATE / 50;       // 20 ms fade in/out, avoids clicks
  int16_t buf[2 * 256];             // left, right, left, right...

  for (float freq : notes) {
    for (int start = 0; start < noteLen; start += 256) {
      for (int k = 0; k < 256; k++) {
        int n = start + k;
        float env = min(1.0f, min((float)n / fade, (float)(noteLen - n) / fade));
        env = max(env, 0.0f);
        int16_t s = (int16_t)(12000 * volumeGain() * env * sinf(2 * PI * freq * n / RATE));
        buf[2 * k] = s; // same sound on both channels
        buf[2 * k + 1] = s;
      }
      out.write((uint8_t *)buf, sizeof buf);
    }
  }
  memset(buf, 0, sizeof buf); // push out a little silence so it ends cleanly
  for (int i = 0; i < 8; i++)
    out.write((uint8_t *)buf, sizeof buf);
  Serial.println("Speaker: played startup chime");
}

#ifdef USE_CABLE
// ============================== CABLE MODE ===================================
static I2SClass tx(I2S_NUM_0);
static bool txOk = false;
static uint32_t txRate = 16000;

void speakerSetup() {
  tx.setPins(SPK_BCLK_PIN, SPK_LRC_PIN, SPK_DIN_PIN);
  txOk = tx.begin(I2S_MODE_STD, txRate, I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_STEREO);
  Serial.printf("Speaker: %s\n", txOk ? "OK (cable mode)" : "FAILED to start I2S");
#if SPK_CHIME
  if (txOk)
    playChime(tx);
#endif
}

// Clicks happen when the speaker jumps straight between silence and sound, so
// playback always fades in over FADE samples, and every stop (end of a line,
// interrupt, data arriving late) ramps smoothly down to silence instead.
static const int FADE = 160;    // 10 ms at 16 kHz
static int fadeInLeft = 0;      // samples still fading in
static int16_t lastOut = 0;     // last sample sent, where a ramp-down starts

bool speakerBeginPcm(uint32_t rate) {
  if (txOk && rate != txRate) { // restart I2S at the new rate
    tx.end();
    txRate = rate;
    tx.setPins(SPK_BCLK_PIN, SPK_LRC_PIN, SPK_DIN_PIN);
    txOk = tx.begin(I2S_MODE_STD, txRate, I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_STEREO);
  }
  fadeInLeft = FADE;
  lastOut = 0;
  return txOk;
}

void speakerWritePcm(const int16_t *samples, size_t n) {
  if (!txOk)
    return;
  const float gain = volumeGain();
  int16_t buf[2 * 256];
  for (size_t start = 0; start < n; start += 256) {
    size_t count = min((size_t)256, n - start);
    for (size_t k = 0; k < count; k++) {
      float g = gain;
      if (fadeInLeft > 0)
        g *= 1.0f - (float)fadeInLeft-- / FADE;
      int16_t s = (int16_t)(samples[start + k] * g);
      buf[2 * k] = s; // mono -> both channels
      buf[2 * k + 1] = s;
    }
    lastOut = buf[2 * (count - 1)];
    tx.write((uint8_t *)buf, count * 2 * sizeof(int16_t)); // waits for room in I2S
  }
}

// Glide from the last sample down to silence; the next write fades back in.
void speakerPausePcm() {
  if (!txOk)
    return;
  int16_t buf[2 * FADE];
  for (int k = 0; k < FADE; k++) {
    int16_t s = (int16_t)(lastOut * (1.0f - (float)(k + 1) / FADE));
    buf[2 * k] = s;
    buf[2 * k + 1] = s;
  }
  tx.write((uint8_t *)buf, sizeof buf);
  lastOut = 0;
  fadeInLeft = FADE;
}

void speakerEndPcm() {
  if (!txOk)
    return;
  speakerPausePcm();
  int16_t buf[2 * 256] = {}; // trailing silence so the last bit isn't cut off
  for (int i = 0; i < 8; i++)
    tx.write((uint8_t *)buf, sizeof buf);
}

void speakerPlayPcm(const int16_t *samples, size_t n, uint32_t rate) {
  if (!speakerBeginPcm(rate))
    return;
  speakerWritePcm(samples, n);
  speakerEndPcm();
}

// URLs need Wi-Fi; in cable mode replies come in through speakerPlayPcm().
void speakerPlay(const char *url) {
  Serial.printf("speaker: can't stream %s in cable mode\n", url);
}
bool speakerIsPlaying() { return false; }
void speakerStop() {}

#else
// ============================== WI-FI MODE ===================================
#include <Audio.h>

static Audio audio;
static char pendingUrl[256];
static volatile bool hasPending = false;
static volatile bool playing = false;
static volatile bool stopRequested = false;

static void speakerTask(void *) {
  for (;;) {
    if (hasPending) {
      hasPending = false;
      playing = audio.connecttohost(pendingUrl);
      if (!playing)
        Serial.printf("speaker: couldn't open %s\n", pendingUrl);
    }
    if (stopRequested) {
      stopRequested = false;
      audio.stopSong();
      playing = false;
    }
    audio.loop();
    if (playing && !audio.isRunning())
      playing = false; // reached the end
    vTaskDelay(1);
  }
}

void speakerSetup() {
#if SPK_CHIME
  { // borrow port 0 for the chime before the audio library takes it
    I2SClass chime(I2S_NUM_0);
    chime.setPins(SPK_BCLK_PIN, SPK_LRC_PIN, SPK_DIN_PIN);
    if (chime.begin(I2S_MODE_STD, 16000, I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_STEREO))
      playChime(chime);
    else
      Serial.println("Speaker: chime FAILED to start I2S");
    chime.end();
  }
#endif
  audio.setPinout(SPK_BCLK_PIN, SPK_LRC_PIN, SPK_DIN_PIN);
  audio.setVolume(SPK_VOLUME);
  xTaskCreatePinnedToCore(speakerTask, "speaker", 8192, nullptr, 3, nullptr, 1);
  Serial.println("Speaker: OK");
}

void speakerPlay(const char *url) {
  strlcpy(pendingUrl, url, sizeof pendingUrl);
  playing = true; // counts as playing from the moment it's asked
  hasPending = true;
}

bool speakerIsPlaying() { return playing || hasPending; }

void speakerStop() {
  hasPending = false;
  stopRequested = true;
}

// Raw playback is only used in cable mode.
bool speakerBeginPcm(uint32_t) { return false; }
void speakerWritePcm(const int16_t *, size_t) {}
void speakerEndPcm() {}
void speakerPausePcm() {}
void speakerPlayPcm(const int16_t *, size_t, uint32_t) {}
#endif
