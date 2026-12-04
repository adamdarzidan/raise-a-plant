#include <Arduino.h>

// EE-250 Digital Pot — sensor chain test
// Reads every sensor on the STEMMA QT / I2C chain and prints the values
// to Serial Monitor (115200 baud) and the OLED.
//
// Written with help from Claude (Anthropic) — acknowledged per course AI-use
// policy.
//
// Wiring (Qwiic-to-jumper cable into the expansion board):
//   VIN -> 3V3   GND -> GND   SDA -> GPIO21   SCL -> GPIO19
//   (this board has no GPIO22, so SCL is moved to 19)
// Chain: AHT20 -> BH1750 -> OLED -> soil sensor (any order works)
//
// Libraries (Arduino IDE -> Library Manager):
//   Adafruit AHTX0, BH1750 (by Christopher Laws), Adafruit SSD1306,
//   Adafruit GFX Library, Adafruit seesaw Library
//   (accept "install all" when it asks about dependencies)

#include "Adafruit_seesaw.h"
#include <Adafruit_AHTX0.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <BH1750.h>
#include <Wire.h>

#define SDA_PIN 8
#define SCL_PIN 9

Adafruit_AHTX0 aht;                           // temp + humidity, address 0x38
BH1750 lightMeter;                            // light, address 0x23
Adafruit_SSD1306 display(128, 64, &Wire, -1); // OLED, address 0x3C
Adafruit_seesaw soil;                         // soil moisture, address 0x36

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

void setup() {
  Serial.begin(115200);
  delay(1000); // give Serial Monitor time to connect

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
    display.println("sensor test...");
    display.display();
  }
}

void loop() {
  float tempC = NAN, humidity = NAN, lux = NAN, soilTempC = NAN;
  int moisture = -1;

  if (ahtOk) {
    sensors_event_t hum, temp;
    aht.getEvent(&hum, &temp);
    tempC = temp.temperature;
    humidity = hum.relative_humidity;
  }
  if (lightOk) {
    lux = lightMeter.readLightLevel();
  }
  if (soilOk) {
    moisture = soil.touchRead(0); // ~200 = very dry, ~2000 = very wet
    soilTempC = soil.getTemp();   // rough, +/- 2 C
  }

  Serial.printf("temp=%.1fC  humidity=%.1f%%  light=%.0f lux  moisture=%d  "
                "soilTemp=%.1fC\n",
                tempC, humidity, lux, moisture, soilTempC);

  if (oledOk) {
    display.clearDisplay();
    display.setCursor(0, 0);
    display.printf("Temp:  %.1f C\n", tempC);
    display.printf("Humid: %.1f %%\n", humidity);
    display.printf("Light: %.0f lux\n", lux);
    display.printf("Soil:  %d\n", moisture);
    display.display();
  }

  delay(2000);
}
