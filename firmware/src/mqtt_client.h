#pragma once

#include "sensor_data.h"

// Same three functions in both modes. Which version gets compiled depends on
// USE_CABLE; see the TRANSPORT SWITCH comment in mqtt_client.cpp.
//   Wi-Fi mode (npm run dev):       real MQTT over Wi-Fi
//   Cable mode (npm run dev:cable): prints readings over USB instead
void mqttSetup();   // Wi-Fi: connects to Wi-Fi + broker. Cable: just logs.
void mqttLoop();    // call every loop(). Wi-Fi: reconnects + handles messages.
void publishReading(const SensorReading &r);

// Tells the server something happened (pots/<id>/event), e.g.
//   potEvent("listening")        a human is talking to this pot
//   potEvent("done", lineId)     finished playing a chat line
// Safe to call from any task.
void potEvent(const char *type, const char *id = "");

extern const char *POT_ID;    // e.g. "pot-3fa21c"
extern const char *MQTT_HOST; // Wi-Fi mode: the server's IP address
