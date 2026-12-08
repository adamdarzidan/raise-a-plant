#pragma once

#include <Arduino.h>

// ICS-43434 I2S mic wiring (change if these pins are taken)
//   3V -> 3V3   GND -> GND   SEL -> GND (left channel)
//   BCLK -> GPIO4   LRCL/WS -> GPIO6   DOUT -> GPIO5
#define MIC_BCLK_PIN 4
#define MIC_WS_PIN 6
#define MIC_DATA_PIN 5

#define MIC_SAMPLE_RATE 16000 // 16 kHz mono 16-bit: what speech-to-text wants

void micSetup(); // starts the I2S mic, flash storage and the listening task

// Start recording now (button press, later the wake word). Recording stops
// on its own after you go quiet, or at the time limit. If you never start
// talking within a few seconds, it cancels.
// waitForSpeechMs: give up if nobody starts talking within this (0 = default 3 s)
void micStartRecording(int waitForSpeechMs = 0);

bool micIsRecording();
bool micHasRecording(); // true once a recording finished (you went quiet)

// The finished recording: 16-bit samples at MIC_SAMPLE_RATE.
// Valid until micClearRecording().
const int16_t *micGetRecording(size_t *numSamples);

// Write the finished recording to flash as a .wav file (e.g. "/recording.wav").
bool micSaveWav(const char *path);

// The finished recording as a complete WAV file in memory (for uploading).
// Returns nullptr if there's no recording or no memory. Caller must free().
uint8_t *micBuildWav(size_t *len);

void micClearRecording(); // call when done with it, so the next one can start
