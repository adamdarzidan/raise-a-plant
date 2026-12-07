#include <Arduino.h>
#include <ArduinoJson.h>

#include "mqtt_client.h"

const char *POT_ID = "pot1";

// Builds the JSON the server expects. Shared by both modes below.
// Sensors that failed are left out (the server stores them as NULL).
static void buildJson(const SensorReading &r, char *buf, size_t len) {
  JsonDocument doc;
  if (!isnan(r.tempC))
    doc["temp"] = r.tempC;
  if (!isnan(r.humidity))
    doc["humidity"] = r.humidity;
  if (!isnan(r.lux))
    doc["lux"] = r.lux;
  if (r.moisture >= 0)
    doc["moisture"] = r.moisture;
  if (!isnan(r.soilTempC))
    doc["soilTemp"] = r.soilTempC;
  serializeJson(doc, buf, len);
}

// to use cable, use the command npm run dev:cable in digital-pot/

#ifdef USE_CABLE

void mqttSetup() {
  Serial.println("cable mode: Wi-Fi off, sending readings over USB");
}

void mqttLoop() {} // nothing to keep alive over the cable

void publishReading(const SensorReading &r) {
  char buf[256];
  buildJson(r, buf, sizeof buf);
  Serial.printf("TELEMETRY %s %s\n", POT_ID, buf);
}

#else
// ---------------------------- WI-FI MODE ------------------------------------
#include <PubSubClient.h>
#include <WiFi.h>

const char *WIFI_SSID = "Adam";
const char *WIFI_PASS = "test12345";
const char *MQTT_HOST = "10.23.130.102";
const uint16_t MQTT_PORT = 1883;

WiFiClient net;
PubSubClient mqtt(net);
char topicTelemetry[48], topicStatus[48], topicCmd[48];

// Commands from the server arrive here (pots/<id>/cmd)
void onMessage(char *topic, byte *payload, unsigned int len) {
  Serial.printf("mqtt: message on %s: %.*s\n", topic, len, (char *)payload);
}

static void connectMqtt() {
  while (!mqtt.connected()) {
    Serial.print("mqtt: connecting... ");
    // last will: broker publishes "offline" for us if we drop off
    if (mqtt.connect(POT_ID, topicStatus, 1, true, "offline")) {
      Serial.println("ok");
      mqtt.publish(topicStatus, "online", true);
      mqtt.subscribe(topicCmd);
    } else {
      Serial.printf("failed (state %d), retrying\n", mqtt.state());
      delay(2000);
    }
  }
}

void mqttSetup() {
  snprintf(topicTelemetry, sizeof topicTelemetry, "pots/%s/telemetry", POT_ID);
  snprintf(topicStatus, sizeof topicStatus, "pots/%s/status", POT_ID);
  snprintf(topicCmd, sizeof topicCmd, "pots/%s/cmd", POT_ID);

  Serial.printf("wifi: connecting to %s", WIFI_SSID);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.printf("\nwifi: connected, ip %s\n",
                WiFi.localIP().toString().c_str());

  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(onMessage);
  mqtt.setBufferSize(512);
}

void mqttLoop() {
  if (!mqtt.connected())
    connectMqtt();
  mqtt.loop();
}

void publishReading(const SensorReading &r) {
  char buf[256];
  buildJson(r, buf, sizeof buf);
  mqtt.publish(topicTelemetry, buf);
}

#endif // USE_CABLE
