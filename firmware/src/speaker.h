#pragma once

#include <Arduino.h>

// MAX98357A I2S amp wiring
//   VIN -> 5V   GND -> GND
//   SD -> 3V3 (keeps the amp on)   GAIN -> not connected
//   BCLK -> GPIO15   LRC -> GPIO16   DIN -> GPIO17
//   speaker + / - -> the amp's screw terminal (never to GND)
#define SPK_BCLK_PIN 15
#define SPK_LRC_PIN 16
#define SPK_DIN_PIN 17

#define SPK_VOLUME 18 // 0-21 (chime and replies both follow this)
#define SPK_CHIME 0   // 1 = beep at startup (tests the wiring without Wi-Fi)

void speakerSetup();               // starts the speaker on I2S port 0
void speakerPlay(const char *url); // Wi-Fi mode: stream an MP3/WAV from a URL
bool speakerIsPlaying();
void speakerStop(); // Wi-Fi mode: stop the URL that's playing           //
                    // Wi-Fi mode: is a URL still playing?

// Cable mode: play raw 16-bit mono samples (blocks until done).
void speakerPlayPcm(const int16_t *samples, size_t n, uint32_t rate);

// Cable mode, piece by piece (to play audio while it's still arriving):
bool speakerBeginPcm(uint32_t rate); // set the sample rate
void speakerWritePcm(const int16_t *samples,
                     size_t n); // play these, blocks ~n/rate s
void speakerEndPcm();           // finish cleanly
void speakerPausePcm(); // ran out of audio for now: fade out instead of clicking
