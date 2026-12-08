#include <Arduino.h>
#include <ArduinoJson.h>

#include "lcd.h"
#include "mqtt_client.h"
#include "voice.h"

// Every pot runs the same firmware: its ID comes from the chip's unique MAC
// address (e.g. "pot-3fa21c"), so 2-3 pots never collide on the broker.
// To pick a name yourself instead, uncomment this:
// #define POT_ID_OVERRIDE "pot1"
static char potIdBuf[16] = "pot";
const char *POT_ID = potIdBuf;

static void makePotId() {
#ifdef POT_ID_OVERRIDE
  strlcpy(potIdBuf, POT_ID_OVERRIDE, sizeof potIdBuf);
#else
  uint64_t mac = ESP.getEfuseMac(); // byte 0 of the MAC is the lowest byte
  snprintf(potIdBuf, sizeof potIdBuf, "pot-%02x%02x%02x", (uint8_t)(mac >> 24),
           (uint8_t)(mac >> 32), (uint8_t)(mac >> 40));
#endif
  Serial.printf("pot id: %s\n", POT_ID);
}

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
  makePotId();
  Serial.println("cable mode: Wi-Fi off, sending readings over USB");
}

void mqttLoop() {} // nothing to keep alive over the cable

void publishReading(const SensorReading &r) {
  char buf[256];
  buildJson(r, buf, sizeof buf);
  Serial.printf("TELEMETRY %s %s\n", POT_ID, buf);
}

// The bridge forwards these lines to pots/<id>/event
void potEvent(const char *type, const char *id) {
  Serial.printf("\nEVENT %s {\"type\":\"%s\",\"id\":\"%s\"}\n", POT_ID, type,
                id);
}

#else
// ---------------------------- WI-FI MODE ------------------------------------
#include <ESPmDNS.h>
#include <mdns.h>
#include <PubSubClient.h>
#include <WiFi.h>

const char *WIFI_SSID = "Jada's iPhone";
const char *WIFI_PASS = "jada2007";

// The computer running the broker + server (npm run dev:noplant). Its network
// name works on any Wi-Fi/hotspot both are on, even when its IP changes.
// Find it with `scutil --get LocalHostName` (+ ".local"). If the name doesn't
// resolve, put the computer's IP address here instead, e.g. "172.20.10.2".
const char *SERVER_NAME = "Adams-MacBook-Pro.local";
const uint16_t MQTT_PORT = 1883;

static char serverIp[40] = "172.20.10.2";
const char *MQTT_HOST = serverIp; // also used by voice.cpp for the HTTP server

WiFiClient net;
PubSubClient mqtt(net);
char topicTelemetry[48], topicStatus[48], topicCmd[48], topicEvent[48];

// Events wait here until loop() can publish them (the MQTT client isn't
// safe to use from other tasks).
struct Event {
  char type[16], id[24];
};
static QueueHandle_t events;

void potEvent(const char *type, const char *id) {
  Event e;
  strlcpy(e.type, type, sizeof e.type);
  strlcpy(e.id, id, sizeof e.id);
  if (events)
    xQueueSend(events, &e, 0);
}

// Commands from the server arrive here (pots/<id>/cmd):
//   {"play":"/audio/x.mp3","emotion":"happy","id":"ab12"}  say a line
//     (+ "listen":true to open the mic afterwards: it asked you something)
//   {"stop":true}                    stop the chat line (a human is talking)
//   {"emotion":"curious","ms":4000}  show that face for 4 s
void onMessage(char *topic, byte *payload, unsigned int len) {
  Serial.printf("mqtt: message on %s: %.*s\n", topic, len, (char *)payload);
  JsonDocument doc;
  if (deserializeJson(doc, payload, len))
    return;
  if (doc["stop"] | false)
    voiceStopRemote();
  if (doc["play"].is<const char *>())
    voicePlayRemote(doc["play"], doc["emotion"] | "neutral", doc["id"] | "",
                    doc["listen"] | false);
  else if (doc["emotion"].is<const char *>())
    lcdPreviewEmotion(doc["emotion"], doc["ms"] | 4000);
}

// Asks the network for host.local and returns the computer's address that
// actually works. A computer can answer with several addresses (e.g. a
// leftover one from another network on the same Wi-Fi card), so each one is
// tried with a quick test connection to the broker, ours-looking ones first.
static IPAddress findOnOurNetwork(const char *host) {
  mdns_result_t *results = nullptr;
  if (mdns_query(host, nullptr, nullptr, MDNS_TYPE_A, 3000, 4, &results) != ESP_OK)
    return IPAddress((uint32_t)0);
  IPAddress found[8];
  int n = 0;
  for (mdns_result_t *r = results; r; r = r->next)
    for (mdns_ip_addr_t *a = r->addr; a && n < 8; a = a->next)
      if (a->addr.type == ESP_IPADDR_TYPE_V4)
        found[n++] = IPAddress(a->addr.u_addr.ip4.addr);
  mdns_query_results_free(results);

  // same first three numbers as our own address = probably the right one
  IPAddress me = WiFi.localIP();
  for (int i = 1; i < n; i++)
    if (found[i][0] == me[0] && found[i][1] == me[1] && found[i][2] == me[2])
      std::swap(found[0], found[i]);

  for (int i = 0; i < n; i++) {
    WiFiClient test;
    bool ok = test.connect(found[i], MQTT_PORT, 1500);
    test.stop();
    Serial.printf("mqtt: %s.local answered with %s: %s\n", host,
                  found[i].toString().c_str(), ok ? "broker there" : "can't reach");
    if (ok)
      return found[i];
  }
  return n ? found[0] : IPAddress((uint32_t)0);
}

// Turns SERVER_NAME into an IP address (name.local via mDNS, or an IP as is).
static bool resolveServer() {
  IPAddress ip;
  const char *dot = strstr(SERVER_NAME, ".local");
  if (ip.fromString(SERVER_NAME)) {
    // already an IP
  } else if (dot) {
    String host = String(SERVER_NAME).substring(0, dot - SERVER_NAME);
    ip = findOnOurNetwork(host.c_str());
  } else {
    WiFi.hostByName(SERVER_NAME, ip);
  }
  if (ip == IPAddress((uint32_t)0)) {
    Serial.printf(
        "mqtt: can't find \"%s\" on this network. Is the computer on the "
        "same Wi-Fi? (Or put its IP in SERVER_NAME.)\n",
        SERVER_NAME);
    return false;
  }
  if (strcmp(serverIp, ip.toString().c_str()) != 0) {
    strlcpy(serverIp, ip.toString().c_str(), sizeof serverIp);
    Serial.printf("mqtt: server %s is at %s\n", SERVER_NAME, serverIp);
  }
  // always (re)set it: even when the address is what serverIp started as,
  // the MQTT library still has to be told
  mqtt.setServer(serverIp, MQTT_PORT);
  return true;
}

static const char *wifiStatusName(wl_status_t s) {
  switch (s) {
  case WL_NO_SSID_AVAIL:
    return "network not found (5 GHz only? hotspot asleep? name typo?)";
  case WL_CONNECT_FAILED:
    return "connect failed (wrong password?)";
  case WL_CONNECTION_LOST:
    return "connection lost";
  case WL_DISCONNECTED:
    return "disconnected / still trying";
  case WL_IDLE_STATUS:
    return "idle";
  default:
    return "other";
  }
}

// Network names are compared loosely: capitals, spaces, apostrophes and other
// punctuation are ignored. iPhones name hotspots with a curly apostrophe
// ("Jada’s iPhone"), which you can't easily type to match, so "Jadas iphone"
// or "Jada's IPhone" here still finds it.
static String looseName(const String &s) {
  String out;
  for (unsigned char c : s)
    if (isalnum(c))
      out += (char)tolower(c); // drops spaces, ' ’ and any other symbols
  return out;
}

// The exact name of our network as broadcast (found by scanWifi()).
static String wifiName = WIFI_SSID;

// How an iPhone would spell the typed name: curly apostrophe, "iPhone".
static String iphoneSpelling(String s) {
  s.replace("'", "\xE2\x80\x99"); // ’
  s.replace("IPhone", "iPhone");
  s.replace("iphone", "iPhone");
  return s;
}
static bool wifiSeen = false; // did the last scan find our network?

// Lists the 2.4 GHz networks the ESP32 can see, and whether ours is one.
static void scanWifi() {
  Serial.println("wifi: scanning...");
  int n = WiFi.scanNetworks();
  bool found = false;
  for (int i = 0; i < n; i++) {
    bool ours = !found && looseName(WiFi.SSID(i)) == looseName(WIFI_SSID);
    if (ours) {
      found = true;
      wifiName = WiFi.SSID(i); // the real spelling, curly apostrophe and all
    }
    Serial.printf("  %s \"%s\"  signal %d dBm  channel %d\n",
                  ours ? "->" : "  ", WiFi.SSID(i).c_str(), WiFi.RSSI(i),
                  WiFi.channel(i));
  }
  wifiSeen = found;
  if (!found)
    Serial.printf(
        "wifi: \"%s\" is NOT visible to the ESP32. It only sees "
        "2.4 GHz: on an iPhone turn on Maximize Compatibility and keep "
        "the Personal Hotspot screen open. Trying it as hidden anyway.\n",
        WIFI_SSID);
  WiFi.scanDelete();
}

static void connectWifi() {
  WiFi.mode(WIFI_STA);
  scanWifi();

  for (int attempt = 1;; attempt++) {
    // not seen in the scan (hidden, e.g. an iPhone with the hotspot screen
    // closed): alternate between the name as typed and the iPhone spelling
    if (!wifiSeen)
      wifiName = attempt % 2 ? String(WIFI_SSID) : iphoneSpelling(WIFI_SSID);
    Serial.printf("wifi: connecting to \"%s\" (attempt %d)\n", wifiName.c_str(),
                  attempt);
    WiFi.begin(wifiName.c_str(), WIFI_PASS);
    for (int i = 0; i < 30 && WiFi.status() != WL_CONNECTED; i++) // ~15 s
      delay(500);

    if (WiFi.status() == WL_CONNECTED)
      break;
    Serial.printf("wifi: failed: %s\n", wifiStatusName(WiFi.status()));
    WiFi.disconnect();
    if (attempt % 3 == 0)
      scanWifi(); // every few tries, look again
  }

  Serial.printf("wifi: connected, ESP32 ip %s\n",
                WiFi.localIP().toString().c_str());
}

static void connectMqtt() {
  while (!mqtt.connected()) {
    if (WiFi.status() != WL_CONNECTED)
      connectWifi();
    if (!resolveServer()) { // looked up every try: the computer's IP may change
      delay(2000);
      continue;
    }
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
  makePotId();
  snprintf(topicTelemetry, sizeof topicTelemetry, "pots/%s/telemetry", POT_ID);
  snprintf(topicStatus, sizeof topicStatus, "pots/%s/status", POT_ID);
  snprintf(topicCmd, sizeof topicCmd, "pots/%s/cmd", POT_ID);
  snprintf(topicEvent, sizeof topicEvent, "pots/%s/event", POT_ID);
  events = xQueueCreate(8, sizeof(Event));

  connectWifi();
  MDNS.begin(POT_ID); // needed to look up SERVER_NAME (and lets you ping
                      // pot-xxxx.local)

  mqtt.setCallback(onMessage);
  mqtt.setBufferSize(512);
}

void mqttLoop() {
  if (!mqtt.connected())
    connectMqtt();
  mqtt.loop();

  Event e;
  while (xQueueReceive(events, &e, 0) == pdTRUE) {
    char buf[96];
    snprintf(buf, sizeof buf, "{\"type\":\"%s\",\"id\":\"%s\"}", e.type, e.id);
    mqtt.publish(topicEvent, buf);
  }
}

void publishReading(const SensorReading &r) {
  char buf[256];
  buildJson(r, buf, sizeof buf);
  mqtt.publish(topicTelemetry, buf);
}

#endif // USE_CABLE
