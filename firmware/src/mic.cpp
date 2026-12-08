// EE-250 Digital Pot — microphone
// Reads the ICS-43434 I2S mic in a background task. When a recording is
// started (button press), it saves audio until the speaker goes quiet or the
// time limit is hit, and can write the result to flash as a WAV file.
//
// Written with help from Claude (Anthropic) — acknowledged per course AI-use
// policy.

#include <ESP_I2S.h>
#include <LittleFS.h>

#include "mic.h"

#define MIC_DEBUG 0 // 1 = print mic levels once a second

// ---- tuning ----
const int CHUNK_MS = 30;            // loudness is checked per chunk
const int SILENCE_MS_TO_STOP = 800; // this much quiet after talking = done
const int START_TIMEOUT_MS = 3000;  // after the button, how long to wait for speech
static volatile int startTimeoutMs = START_TIMEOUT_MS; // this recording's wait
const int MAX_RECORD_SECONDS = 10;  // hard cap
const float SPEECH_FACTOR = 3.0;    // speech = this many times the noise floor
const float MIN_SPEECH_RMS = 200;   // ignore tiny sounds in a dead-quiet room
const int GAIN_SHIFT = 4;           // 24-bit sample >> this = 16-bit; lower = louder
const int PREROLL_MS = 300;         // keep this much before your first word
const int TAIL_MS = 200;            // keep this much quiet after your last word

// The mic sleeps (sends zeros) at 16 kHz, so run it at 48 kHz and average
// every 3 samples down to 16 kHz.
const int I2S_RATE = 48000;
const int DECIMATE = I2S_RATE / MIC_SAMPLE_RATE; // 3

const int CHUNK_SAMPLES = MIC_SAMPLE_RATE * CHUNK_MS / 1000; // 480 at 16 kHz
const size_t MAX_SAMPLES = (size_t)MIC_SAMPLE_RATE * MAX_RECORD_SECONDS;

enum MicState { LISTENING, RECORDING, DONE };

static I2SClass i2s(I2S_NUM_1); // port 0 is left free for the speaker library
static int16_t *recording = nullptr; // in PSRAM
static volatile size_t recLen = 0;
static volatile MicState state = LISTENING;
static float noiseFloor = 300; // running average loudness while idle
static bool fsOk = false;

static int32_t raw[CHUNK_SAMPLES * DECIMATE]; // one chunk at 48 kHz

// Reads one chunk, converts it to 16 kHz 16-bit samples in out[], returns RMS.
static float readChunk(int16_t *out) {
  static float dcIn = 0, dcOut = 0; // DC-offset filter memory

  size_t got = i2s.readBytes((char *)raw, sizeof(raw)) / sizeof(int32_t);
  size_t n = got / DECIMATE;

  double sumSq = 0;
  for (size_t i = 0; i < n; i++) {
    // average 3 samples -> 1 (48 kHz -> 16 kHz). >> 8 drops the padding byte:
    // the mic sends 24-bit audio in the top of a 32-bit slot.
    int32_t sum = 0;
    for (int k = 0; k < DECIMATE; k++)
      sum += raw[i * DECIMATE + k] >> 8;
    float x = (float)sum / DECIMATE;

    // remove any constant offset so silence sits at 0
    float y = x - dcIn + 0.995f * dcOut;
    dcIn = x;
    dcOut = y;

    int32_t s = (int32_t)(y / (1 << GAIN_SHIFT));
    s = constrain(s, -32768, 32767);
    out[i] = (int16_t)s;
    sumSq += (double)s * s;
  }
  return n ? sqrt(sumSq / n) : 0;
}

static void micTask(void *) {
  int16_t chunk[CHUNK_SAMPLES];
  int quietMs = 0, waitedMs = 0;
  bool heardSpeech = false;
  MicState prev = LISTENING;

  for (;;) {
    float rms = readChunk(chunk);
    float threshold = max(noiseFloor * SPEECH_FACTOR, MIN_SPEECH_RMS);
    bool loud = rms > threshold;

#if MIC_DEBUG
    static unsigned long lastDbg = 0;
    if (millis() - lastDbg > 1000) {
      lastDbg = millis();
      Serial.printf("mic dbg: rms=%.0f noise=%.0f threshold=%.0f state=%d\n", rms,
                    noiseFloor, threshold, (int)state);
    }
#endif

    if (state == LISTENING && !loud) {
      // slowly learn how loud the room is when nobody is talking
      noiseFloor = noiseFloor * 0.95 + rms * 0.05;
    }

    if (state == RECORDING) {
      if (prev != RECORDING) { // a new recording just started
        quietMs = 0;
        waitedMs = 0;
        heardSpeech = false;
      }

      // add this chunk to the end of the recording
      size_t room = MAX_SAMPLES - recLen;
      size_t n = min((size_t)CHUNK_SAMPLES, room);
      memcpy(recording + recLen, chunk, n * sizeof(int16_t));
      recLen += n;

      if (loud) {
        if (!heardSpeech) {
          // first word: drop the silence since the button press (less to send),
          // keeping a short lead-in so the start of the word isn't clipped
          size_t keep = min((size_t)recLen, (size_t)(MIC_SAMPLE_RATE * PREROLL_MS / 1000) + n);
          memmove(recording, recording + recLen - keep, keep * sizeof(int16_t));
          recLen = keep;
        }
        heardSpeech = true;
        quietMs = 0;
      } else {
        quietMs += CHUNK_MS;
      }
      waitedMs += CHUNK_MS;
      bool full = recLen >= MAX_SAMPLES;

      if (!heardSpeech && waitedMs >= startTimeoutMs) {
        Serial.println("mic: no speech heard, cancelled");
        recLen = 0;
        state = LISTENING;
      } else if ((heardSpeech && quietMs >= SILENCE_MS_TO_STOP) || full) {
        // drop most of the silence that told us you were done
        size_t trim = (size_t)MIC_SAMPLE_RATE * max(0, quietMs - TAIL_MS) / 1000;
        if (trim < recLen)
          recLen -= trim;
        state = DONE; // main loop picks it up
      }
    }
    // DONE: keep reading (so the I2S buffer doesn't overflow) but ignore it

    prev = state;
  }
}

void micSetup() {
  recording = (int16_t *)ps_malloc(MAX_SAMPLES * sizeof(int16_t));
  if (!recording) {
    Serial.println("Mic:    no PSRAM for buffer");
    return;
  }

  fsOk = LittleFS.begin(true); // true = format it the first time
  Serial.printf("Flash:  %s\n", fsOk ? "OK" : "LittleFS FAILED");

  i2s.setPins(MIC_BCLK_PIN, MIC_WS_PIN, -1, MIC_DATA_PIN);
  bool ok = i2s.begin(I2S_MODE_STD, I2S_RATE, I2S_DATA_BIT_WIDTH_32BIT,
                      I2S_SLOT_MODE_MONO, I2S_STD_SLOT_LEFT);
  Serial.printf("Mic:    %s\n", ok ? "OK" : "FAILED");
  if (!ok)
    return;

  // own task so listening never waits on sensors / MQTT / the eyes
  xTaskCreatePinnedToCore(micTask, "mic", 8192, nullptr, 2, nullptr, 0);
}

void micStartRecording(int waitForSpeechMs) {
  if (state != LISTENING)
    return;
  startTimeoutMs = waitForSpeechMs > 0 ? waitForSpeechMs : START_TIMEOUT_MS;
  recLen = 0;
  state = RECORDING;
}

bool micIsRecording() { return state == RECORDING; }
bool micHasRecording() { return state == DONE; }

const int16_t *micGetRecording(size_t *numSamples) {
  *numSamples = recLen;
  return recording;
}

void micClearRecording() {
  recLen = 0;
  state = LISTENING;
}

// Standard 44-byte header that turns raw samples into a .wav file.
struct __attribute__((packed)) WavHeader {
  char riff[4] = {'R', 'I', 'F', 'F'};
  uint32_t fileSize;                       // whole file minus these first 8 bytes
  char wave[4] = {'W', 'A', 'V', 'E'};
  char fmt[4] = {'f', 'm', 't', ' '};
  uint32_t fmtSize = 16;
  uint16_t format = 1;                     // 1 = plain PCM samples
  uint16_t channels = 1;                   // mono
  uint32_t sampleRate = MIC_SAMPLE_RATE;
  uint32_t byteRate = MIC_SAMPLE_RATE * 2; // samples/sec * 2 bytes each
  uint16_t blockAlign = 2;
  uint16_t bitsPerSample = 16;
  char data[4] = {'d', 'a', 't', 'a'};
  uint32_t dataSize;                       // bytes of samples that follow
};
static_assert(sizeof(WavHeader) == 44, "WAV header must be 44 bytes");

static WavHeader makeHeader() {
  WavHeader h;
  h.dataSize = recLen * sizeof(int16_t);
  h.fileSize = sizeof(WavHeader) - 8 + h.dataSize;
  return h;
}

bool micSaveWav(const char *path) {
  if (!fsOk || state != DONE)
    return false;

  File f = LittleFS.open(path, "w");
  if (!f)
    return false;

  WavHeader h = makeHeader();
  bool ok = f.write((uint8_t *)&h, sizeof(h)) == sizeof(h) &&
            f.write((uint8_t *)recording, h.dataSize) == h.dataSize;
  f.close();
  return ok;
}

uint8_t *micBuildWav(size_t *len) {
  if (state != DONE)
    return nullptr;

  WavHeader h = makeHeader();
  *len = sizeof(h) + h.dataSize;
  uint8_t *wav = (uint8_t *)ps_malloc(*len); // header + samples in one block
  if (!wav)
    return nullptr;

  memcpy(wav, &h, sizeof(h));
  memcpy(wav + sizeof(h), recording, h.dataSize);
  return wav;
}
