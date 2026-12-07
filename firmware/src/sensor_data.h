#pragma once

#include <Adafruit_AHTX0.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <Adafruit_seesaw.h>
#include <BH1750.h>
#include <Wire.h>

#define SDA_PIN 8
#define SCL_PIN 9

// One snapshot of every sensor. NAN / -1 means that sensor didn't respond.
struct SensorReading {
  float tempC = NAN;
  float humidity = NAN;
  float lux = NAN;
  int moisture = -1;
  float soilTempC = NAN;
};

extern Adafruit_AHTX0 aht;        // address 0x38
extern BH1750 lightMeter;         // address 0x23
extern Adafruit_SSD1306 display;  // address 0x3C
extern Adafruit_seesaw soil;      // address 0x36
extern bool ahtOk, lightOk, oledOk, soilOk;

void sensorSetup();
void scanI2C();
SensorReading readSensors();
void printReading(const SensorReading &r);
void showReading(const SensorReading &r);
