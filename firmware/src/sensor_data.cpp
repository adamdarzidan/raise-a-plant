// EE-250 Digital Pot — sensors
// Reads every sensor on the STEMMA QT / I2C chain and shows the values
// on Serial Monitor (115200 baud) and the OLED.
//
// Written with help from Claude (Anthropic) — acknowledged per course AI-use
// policy.
//
// Wiring (Qwiic-to-jumper cable into the expansion board):
//   VIN -> 3V3   GND -> GND   SDA -> GPIO8   SCL -> GPIO9
// Chain: AHT20 -> BH1750 -> OLED -> soil sensor (any order works)

#include <Arduino.h>

#include "sensor_data.h"

Adafruit_AHTX0 aht;
BH1750 lightMeter;
Adafruit_SSD1306 display(128, 64, &Wire, -1);
Adafruit_seesaw soil;

bool ahtOk = false, lightOk = false, oledOk = false, soilOk = false;

// Lists every device that answers on the I2C bus.
void scanI2C() {
  Serial.println("\nScanning I2C bus...");
  int found = 0;
  for (uint8_t addr = 1; addr < 127; addr++) {
    Wire.beginTransmission(addr);
    if (Wire.endTransmission() == 0) {
      Serial.printf("  found device at 0x%02X\n", addr);
      found++;
    }
  }
  Serial.printf("Scan done: %d device(s). Expect 0x23, 0x36, 0x38, 0x3C\n\n",
                found);
}

void sensorSetup() {
  Wire.begin(SDA_PIN, SCL_PIN);
  scanI2C();

  ahtOk = aht.begin();
  lightOk = lightMeter.begin(BH1750::CONTINUOUS_HIGH_RES_MODE);
  oledOk = display.begin(SSD1306_SWITCHCAPVCC, 0x3D);
  soilOk = soil.begin(0x36);

  Serial.printf("AHT20:  %s\n", ahtOk ? "OK" : "NOT FOUND");
  Serial.printf("BH1750: %s\n", lightOk ? "OK" : "NOT FOUND");
  Serial.printf("OLED:   %s\n", oledOk ? "OK" : "NOT FOUND");
  Serial.printf("Soil:   %s\n", soilOk ? "OK" : "NOT FOUND");

  if (oledOk) {
    display.clearDisplay();
    display.setTextColor(SSD1306_WHITE);
    display.setTextSize(1);
    display.setCursor(0, 0);
    display.println("Digital Pot");
    display.println("starting...");
    display.display();
  }
}

SensorReading readSensors() {
  SensorReading r;
  if (ahtOk) {
    sensors_event_t hum, temp;
    aht.getEvent(&hum, &temp);
    r.tempC = temp.temperature;
    r.humidity = hum.relative_humidity;
  }
  if (lightOk) {
    r.lux = lightMeter.readLightLevel();
  }
  if (soilOk) {
    r.moisture = soil.touchRead(0); // ~200 = very dry, ~2000 = very wet
    r.soilTempC = soil.getTemp();   // rough, +/- 2 C
  }
  return r;
}

void printReading(const SensorReading &r) {
  Serial.printf("temp=%.1fC  humidity=%.1f%%  light=%.0f lux  moisture=%d  "
                "soilTemp=%.1fC\n",
                r.tempC, r.humidity, r.lux, r.moisture, r.soilTempC);
}

void showReading(const SensorReading &r) {
  if (!oledOk)
    return;
  display.clearDisplay();
  display.setCursor(0, 0);
  display.printf("Temp:  %.1f C\n", r.tempC);
  display.printf("Humid: %.1f %%\n", r.humidity);
  display.printf("Light: %.0f lux\n", r.lux);
  display.printf("Soil:  %d\n", r.moisture);
  display.display();
}
