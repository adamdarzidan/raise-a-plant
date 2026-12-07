#pragma once

#include "sensor_data.h"

// Same three functions in both modes. Which version gets compiled depends on
// USE_CABLE; see the TRANSPORT SWITCH comment in mqtt_client.cpp.
//   Wi-Fi mode (npm run dev):       real MQTT over Wi-Fi
//   Cable mode (npm run dev:cable): prints readings over USB instead
void mqttSetup();   // Wi-Fi: connects to Wi-Fi + broker. Cable: just logs.
void mqttLoop();    // call every loop(). Wi-Fi: reconnects + handles messages.
void publishReading(const SensorReading &r);
