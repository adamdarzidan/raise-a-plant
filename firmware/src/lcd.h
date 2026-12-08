#pragma once

#include <stdint.h>

#include "sensor_data.h"

// The plant's face: animated eyes + mouth on the OLED, plus the board's RGB
// LED as a mood light.
//
// Normally the face shows how the plant is doing (its environment: thirsty,
// hot, cold, dark, happy...). While it listens, thinks and talks it switches
// to those faces, and while talking it shows the emotion Claude picked for
// the reply. When it's done talking it goes back to the environment face.
//
// Every function here is safe to call from any task (e.g. the voice task):
// they only leave a request that lcdLoop() picks up.

// Soil moisture below this = "thirsty" face. Sensor reads ~200 dry, ~2000 wet.
#define DRY_THRESHOLD 400

void lcdSetup();                          // call after sensorSetup() (needs Wire)
void lcdLoop();                           // call every loop(); animates everything
void lcdShowMood(const SensorReading &r); // resting face from the latest reading

void lcdListening();                   // button pressed, recording
void lcdThinking();                    // waiting for the server's reply
void lcdSpeaking(const char *emotion); // reply playing; emotion name from Claude
void lcdTalkLevel(uint8_t level);      // 0-255 loudness right now: opens the mouth
void lcdDoneSpeaking();                // back to the environment face (after a moment)
void lcdIdle();                        // back to the environment face right away

// Show an emotion for a while without talking (e.g. sent from the dashboard).
void lcdPreviewEmotion(const char *emotion, uint32_t ms);
