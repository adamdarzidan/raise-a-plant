// EE-250 Digital Pot
// Reads the sensors, shows them on the OLED, and publishes them over MQTT.
//
// Written with help from Claude (Anthropic) — acknowledged per course AI-use
// policy.

#include <Arduino.h>

#include "mqtt_client.h"
#include "sensor_data.h"

const unsigned long READ_INTERVAL_MS = 2000;     // update serial + OLED
const unsigned long PUBLISH_INTERVAL_MS = 10000; // send to server

unsigned long lastRead = 0, lastPublish = 0;

void setup() {
  Serial.begin(115200);
  delay(1000); // give Serial Monitor time to connect

  sensorSetup();
  mqttSetup();
}

void loop() {
  mqttLoop(); // must run often, so no long delay() in here

  unsigned long now = millis();
  if (now - lastRead < READ_INTERVAL_MS)
    return;
  lastRead = now;

  SensorReading r = readSensors();
  printReading(r);
  showReading(r);

  if (now - lastPublish >= PUBLISH_INTERVAL_MS) {
    lastPublish = now;
    publishReading(r);
  }
}
