// EE-250 Digital Pot
// Reads the sensors, shows them on the OLED, and publishes them over MQTT.
//
// Written with help from Claude (Anthropic) — acknowledged per course AI-use
// policy.

#include <Arduino.h>

#include "lcd.h"
#include "mic.h"
#include "mqtt_client.h"
#include "sensor_data.h"
#include "speaker.h"
#include "voice.h"

#define TALK_BUTTON_PIN 7 // button between GPIO7 and GND (0 = the BOOT button)

const unsigned long READ_INTERVAL_MS = 2000;     // update serial + OLED mood
const unsigned long PUBLISH_INTERVAL_MS = 10000; // send to server

unsigned long lastRead = 0, lastPublish = 0;

void setup() {
#ifdef USE_CABLE
  Serial.setRxBufferSize(32768); // room for reply audio arriving over USB
  // Cable speed. Must match --baud in package.json (plant:cable) and
  // monitor_speed in platformio.ini. 2000000 garbled data over jumper wires;
  // if replies show "CORRUPTED", try 500000 or 460800.
  Serial.begin(750000);
#else
  Serial.begin(115200);
#endif
  delay(1000); // give Serial Monitor time to connect

  sensorSetup(); // starts Wire, so it must come before lcdSetup()
  lcdSetup();
  micSetup();
  pinMode(TALK_BUTTON_PIN, INPUT_PULLUP); // reads HIGH normally, LOW when pressed
  speakerSetup(); // startup chime plays here, before Wi-Fi (which can take a while)
  mqttSetup();    // connects Wi-Fi, which voice replies need
  voiceSetup();   // sends recordings to the server, plays the replies
}

void loop() {
  mqttLoop(); // must run often, so no long delay() in here
  lcdLoop();  // animates the eyes; must also run every loop

  // Button down = a human wants to talk. If the plant is talking, it stops
  // first; the server tells every other pot to hush too.
  static bool wasPressed = false, wantToListen = false;
  bool pressed = digitalRead(TALK_BUTTON_PIN) == LOW;
  if (pressed && !wasPressed && !micIsRecording()) {
    if (voiceIsSpeaking()) {
      voiceInterrupt();
      wantToListen = true;
    } else if (!voiceIsBusy()) { // (ignored while it's waiting on the server)
      wantToListen = true;
    }
    if (wantToListen)
      potEvent("listening");
  }
  wasPressed = pressed;
  if (wantToListen && !voiceIsBusy()) { // once it has stopped talking
    wantToListen = false;
    Serial.println("mic: listening...");
    micStartRecording();
    lcdListening(); // listening face
  }

  // stopped listening without hearing anything: back to the normal face
  static bool wasRecording = false;
  bool recording = micIsRecording();
  if (wasRecording && !recording && !micHasRecording() && !voiceIsBusy())
    lcdIdle();
  wasRecording = recording;
  // finished recordings are picked up by the voice task (voice.cpp)

  unsigned long now = millis();
  if (now - lastRead < READ_INTERVAL_MS)
    return;
  lastRead = now;

  SensorReading r = readSensors();
  printReading(r);
  lcdShowMood(r);

  if (now - lastPublish >= PUBLISH_INTERVAL_MS) {
    lastPublish = now;
    publishReading(r);
  }
}
