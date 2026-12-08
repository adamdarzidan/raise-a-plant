// EE-250 Digital Pot — the plant's face
// Animated eyes (FluxGarage RoboEyes), a mouth and little extras (tears,
// hearts, zzz, anger marks...) on the OLED, plus the board's RGB LED as a
// mood light. See lcd.h for how the face is chosen.
//
// Written with help from Claude (Anthropic) — acknowledged per course AI-use
// policy.

#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <Arduino.h>
#include <Wire.h>

#include "lcd.h"

// ---------------------------------------------------------------- settings --
// Environment thresholds for the resting face (moisture: see DRY_THRESHOLD).
const float HOT_C = 30;      // air above this: sweating
const float COLD_C = 15;     // air below this: shivering
const int SOGGY = 1800;      // soil above this: overwatered
const float DARK_LUX = 5;    // light below this: asleep

// Mood light. The DevKitC-1's RGB LED is on GPIO48 (board v1.0) or GPIO38
// (v1.1). If it stays dark, set LED_PIN to 38.
#define LED_ENABLED 1
#define LED_PIN RGB_BUILTIN
const uint8_t LED_BRIGHTNESS = 40; // 0-255; the onboard LED is very bright

const uint32_t LINGER_MS = 1200; // keep the talking face this long after
const int EYE_AREA_H = 46;       // eyes live in the top 46 rows...
const int MOUTH_X = 64, MOUTH_Y = 55; // ...and the mouth below them

// ---------------------------------------------------------- display + eyes --
static void drawOverlay(); // mouth + extras, drawn on top of the eyes

// RoboEyes clears the screen, draws the eyes and calls display(). This wrapper
// adds the mouth and extras right before the frame is sent to the screen.
class FaceDisplay : public Adafruit_SSD1306 {
public:
  using Adafruit_SSD1306::Adafruit_SSD1306;
  void display() {
    drawOverlay();
    Adafruit_SSD1306::display();
  }
};

static FaceDisplay oled(128, 64, &Wire, -1);

// Included last on purpose: it #defines short names like N, E, S, W, ON, OFF,
// DEFAULT, HAPPY, TIRED that would clash with names in other headers.
#include <FluxGarage_RoboEyes.h>

static RoboEyes<FaceDisplay> eyes(oled);
static bool oledOk = false;

// ------------------------------------------------------------- expressions --
enum Mouth : uint8_t {
  M_SMILE_SM, M_SMILE, M_BIG_SMILE, M_GRIN, M_TEETH, M_FROWN, M_FLAT,
  M_O, M_SMALL_O, M_WAVY, M_SMIRK,
};
enum Extra : uint16_t {
  X_TEARS = 1 << 0, X_BLUSH = 1 << 1, X_HEARTS = 1 << 2, X_ZZZ = 1 << 3,
  X_QUESTION = 1 << 4, X_EXCLAIM = 1 << 5, X_VEIN = 1 << 6, X_SPARKLE = 1 << 7,
  X_DOTS = 1 << 8, X_STEAM = 1 << 9, X_DROP = 1 << 10, X_WAVES = 1 << 11,
};
enum Anim : uint8_t { A_NONE, A_LAUGH, A_CONFUSED, A_BLINK };
enum Light : uint8_t { L_SOLID, L_BREATHE, L_SLOW, L_PULSE, L_FLICKER, L_HEARTBEAT, L_RAINBOW };
const uint8_t WANDER = 255; // eyes glance around instead of a fixed direction
const uint8_t CENTER = 0;

struct Expression {
  const char *name;
  uint8_t mood;            // RoboEyes eyelids: DEFAULT, TIRED, ANGRY, HAPPY
  uint8_t w, h, h2;        // eye size (h2 = right eye height, 0 = same as left)
  uint8_t radius;          // eye corner roundness
  int8_t space;            // gap between the eyes
  uint8_t look;            // CENTER, WANDER or a direction (N, NE, E, ... NW)
  bool curious;            // eyes grow when looking to the side
  uint8_t shiver;          // 0 none, 1 side to side, 2 up and down
  bool sweat;              // sweat drops on the forehead
  uint8_t anim;            // one-shot animation, repeated every animEvery ms
  uint16_t animEvery;
  uint8_t mouth;
  uint16_t extras;
  uint8_t r, g, b;         // mood light colour
  uint8_t light;           // mood light pattern
};

// The first block is the emotions Claude can pick: names must match EMOTIONS
// in server/src/ai/index.ts. The rest are the listening/thinking faces and the
// resting faces for the environment.
static const Expression FACES[] = {
  // name         mood     w   h  h2 rad sp look    cur sh sweat anim     every  mouth        extras                 r    g    b   light
  {"neutral",     DEFAULT, 36, 32, 0,  8, 10, WANDER, 0, 0, 0, A_NONE,      0, M_SMILE_SM, 0,                     120, 120, 120, L_BREATHE},
  {"happy",       HAPPY,   36, 32, 0,  8, 10, WANDER, 0, 0, 0, A_NONE,      0, M_SMILE,    0,                       0, 255,  40, L_BREATHE},
  {"excited",     HAPPY,   40, 36, 0, 12,  8, N,      0, 2, 0, A_NONE,      0, M_BIG_SMILE, X_SPARKLE | X_EXCLAIM,  0,   0,   0, L_RAINBOW},
  {"laughing",    HAPPY,   36, 30, 0,  8, 10, CENTER, 0, 0, 0, A_LAUGH,   900, M_BIG_SMILE, X_SPARKLE,            255, 200,   0, L_PULSE},
  {"love",        HAPPY,   36, 32, 0, 14, 10, CENTER, 0, 0, 0, A_NONE,      0, M_SMILE,    X_HEARTS | X_BLUSH,    255,  30, 120, L_HEARTBEAT},
  {"smug",        TIRED,   36, 28, 0,  8, 10, W,      0, 0, 0, A_NONE,      0, M_SMIRK,    0,                     150,   0, 255, L_SOLID},
  {"evil",        ANGRY,   36, 28, 0,  6, 10, CENTER, 0, 0, 0, A_NONE,      0, M_GRIN,     0,                     200,   0,  80, L_PULSE},
  {"angry",       ANGRY,   36, 32, 0,  8, 10, CENTER, 0, 0, 0, A_NONE,      0, M_FROWN,    X_VEIN,                255,   0,   0, L_PULSE},
  {"furious",     ANGRY,   40, 30, 0,  4,  6, CENTER, 0, 1, 0, A_NONE,      0, M_TEETH,    X_VEIN | X_STEAM,      255,   0,   0, L_FLICKER},
  {"sad",         TIRED,   34, 30, 0,  8, 12, S,      0, 0, 0, A_NONE,      0, M_FROWN,    0,                       0,  40, 255, L_BREATHE},
  {"crying",      TIRED,   34, 28, 0,  8, 12, S,      0, 0, 0, A_NONE,      0, M_WAVY,     X_TEARS,                 0,  60, 255, L_PULSE},
  {"scared",      DEFAULT, 30, 38, 0, 12, 16, CENTER, 0, 1, 1, A_NONE,      0, M_WAVY,     0,                     160, 160, 255, L_FLICKER},
  {"surprised",   DEFAULT, 40, 40, 0, 20,  8, CENTER, 0, 0, 0, A_NONE,      0, M_O,        X_EXCLAIM,             255, 255, 255, L_SOLID},
  {"confused",    DEFAULT, 36, 36, 24, 10, 10, CENTER, 0, 0, 0, A_CONFUSED, 2500, M_WAVY,  X_QUESTION,            255, 160,   0, L_BREATHE},
  {"sleepy",      TIRED,   36, 24, 0,  8, 10, S,      0, 0, 0, A_NONE,      0, M_SMALL_O,  X_ZZZ,                   0,   0,  90, L_SLOW},
  {"curious",     DEFAULT, 36, 34, 0, 10, 10, WANDER, 1, 0, 0, A_NONE,      0, M_SMALL_O,  0,                       0, 200, 200, L_BREATHE},
  {"embarrassed", HAPPY,   34, 30, 0, 10, 10, SE,     0, 0, 1, A_NONE,      0, M_WAVY,     X_BLUSH,               255,  60,  60, L_BREATHE},
  // activities
  {"listening",   DEFAULT, 38, 36, 0, 14, 10, N,      0, 0, 0, A_NONE,      0, M_SMALL_O,  X_WAVES,                 0, 200, 255, L_BREATHE},
  {"thinking",    DEFAULT, 36, 30, 0,  8, 10, NE,     0, 0, 0, A_BLINK,  2000, M_FLAT,     X_DOTS,                150,   0, 255, L_PULSE},
  // environment (resting faces); "sleepy" above doubles as the dark face
  {"content",     HAPPY,   36, 32, 0,  8, 10, WANDER, 0, 0, 0, A_NONE,      0, M_SMILE,    0,                       0, 255,  40, L_SLOW},
  {"thirsty",     TIRED,   34, 28, 0,  8, 10, S,      0, 0, 0, A_NONE,      0, M_FROWN,    X_DROP,                255,  90,   0, L_PULSE},
  {"hot",         TIRED,   36, 30, 0,  8, 10, WANDER, 0, 0, 1, A_NONE,      0, M_WAVY,     0,                     255,  40,   0, L_BREATHE},
  {"cold",        DEFAULT, 32, 32, 0, 10, 12, CENTER, 0, 1, 0, A_NONE,      0, M_WAVY,     0,                       0,  80, 255, L_SOLID},
  {"soggy",       DEFAULT, 32, 36, 0, 12, 12, WANDER, 0, 0, 1, A_NONE,      0, M_WAVY,     0,                       0, 255, 200, L_BREATHE},
};
const int NUM_FACES = sizeof FACES / sizeof FACES[0];

static int faceIndex(const char *name) {
  for (int i = 0; i < NUM_FACES; i++)
    if (name && strcmp(FACES[i].name, name) == 0)
      return i;
  return 0; // unknown -> neutral
}

// ------------------------------------------------- state (shared by tasks) --
enum Activity : uint8_t { ACT_IDLE, ACT_LISTENING, ACT_THINKING, ACT_SPEAKING };
static volatile Activity activity = ACT_IDLE;
static volatile int speakFace = 0;       // emotion while speaking
static volatile int holdFace = -1;       // shown until holdUntil (linger/preview)
static volatile uint32_t holdUntil = 0;
static volatile uint8_t talkLevel = 0;   // loudness fed by the voice code
static volatile uint32_t talkLevelAt = 0;

static int envFace = faceIndex("content"); // only touched by loop()
static const Expression *shown = nullptr;  // what's on screen now
static uint32_t lastAnim = 0;
static float mouthOpen = 0;                // 0-1, smoothed

void lcdListening() { activity = ACT_LISTENING; }
void lcdThinking() { activity = ACT_THINKING; }
void lcdSpeaking(const char *emotion) {
  speakFace = faceIndex(emotion);
  activity = ACT_SPEAKING;
}
void lcdTalkLevel(uint8_t level) {
  talkLevel = level;
  talkLevelAt = millis();
}
void lcdDoneSpeaking() {
  holdFace = activity == ACT_SPEAKING ? speakFace : -1;
  holdUntil = millis() + LINGER_MS;
  activity = ACT_IDLE;
}
void lcdIdle() {
  holdFace = -1;
  activity = ACT_IDLE;
}
void lcdPreviewEmotion(const char *emotion, uint32_t ms) {
  holdFace = faceIndex(emotion);
  holdUntil = millis() + ms;
}

// ------------------------------------------------------------------ eyes ----
static void applyFace(const Expression &f) {
  eyes.setMood(f.mood);
  eyes.setWidth(f.w, f.w);
  eyes.setHeight(f.h, f.h2 ? f.h2 : f.h);
  eyes.setBorderradius(f.radius, f.radius);
  eyes.setSpacebetween(f.space);
  eyes.setCuriosity(f.curious);
  eyes.setIdleMode(f.look == WANDER, 2, 2);
  if (f.look != WANDER)
    eyes.setPosition(f.look); // CENTER is RoboEyes' DEFAULT (0)
  eyes.setHFlicker(f.shiver == 1, 2);
  eyes.setVFlicker(f.shiver == 2, 1);
  eyes.setSweat(f.sweat);
}

// ----------------------------------------------------------------- mouth ----
// A curved line: depth > 0 smiles (middle lower), depth < 0 frowns.
static void curve(int cx, int cy, int hw, int depth) {
  int py = 0;
  for (int x = -hw; x <= hw; x++) {
    int y = cy + depth - depth * x * x / (hw * hw);
    if (x > -hw) {
      oled.drawLine(cx + x - 1, py, cx + x, y, SSD1306_WHITE);
      oled.drawLine(cx + x - 1, py + 1, cx + x, y + 1, SSD1306_WHITE);
    }
    py = y;
  }
}

static void wavy(int cx, int cy, int hw, uint32_t t) {
  int py = 0;
  for (int x = -hw; x <= hw; x++) {
    int y = cy + (int)roundf(2 * sinf(x * 0.7f + t / 150.0f));
    if (x > -hw) {
      oled.drawLine(cx + x - 1, py, cx + x, y, SSD1306_WHITE);
      oled.drawLine(cx + x - 1, py + 1, cx + x, y + 1, SSD1306_WHITE);
    }
    py = y;
  }
}

// Rows of teeth: white block with black gaps
static void teeth(int x, int y, int w, int h, int gap) {
  oled.fillRect(x, y, w, h, SSD1306_WHITE);
  oled.drawFastHLine(x, y + h / 2, w, SSD1306_BLACK);
  if (gap > 0)
    oled.fillRect(x, y + h / 2 - gap / 2, w, gap, SSD1306_BLACK);
  for (int i = x + 4; i < x + w - 1; i += 4)
    oled.drawFastVLine(i, y, h, SSD1306_BLACK);
}

static void drawMouthResting(uint8_t m, uint32_t t) {
  const int X = MOUTH_X, Y = MOUTH_Y;
  switch (m) {
  case M_SMILE_SM: curve(X, Y - 2, 8, 3); break;
  case M_SMILE: curve(X, Y - 3, 12, 5); break;
  case M_BIG_SMILE: // D shape
    oled.fillRoundRect(X - 12, Y - 5, 24, 11, 5, SSD1306_WHITE);
    oled.fillRect(X - 12, Y - 5, 24, 3, SSD1306_WHITE);
    break;
  case M_GRIN: // wide evil grin, corners curled up
    oled.fillRoundRect(X - 14, Y - 4, 28, 9, 4, SSD1306_WHITE);
    oled.fillRect(X - 14, Y - 4, 28, 3, SSD1306_WHITE);
    oled.drawFastHLine(X - 14, Y, 28, SSD1306_BLACK);
    for (int i = X - 10; i < X + 14; i += 4)
      oled.drawFastVLine(i, Y - 4, 9, SSD1306_BLACK);
    oled.drawLine(X - 14, Y - 4, X - 18, Y - 8, SSD1306_WHITE);
    oled.drawLine(X + 13, Y - 4, X + 17, Y - 8, SSD1306_WHITE);
    break;
  case M_TEETH: // clenched, corners pulled down
    teeth(X - 13, Y - 4, 26, 9, 0);
    oled.drawLine(X - 13, Y + 4, X - 17, Y + 8, SSD1306_WHITE);
    oled.drawLine(X + 12, Y + 4, X + 16, Y + 8, SSD1306_WHITE);
    break;
  case M_FROWN: curve(X, Y + 3, 11, -5); break;
  case M_FLAT: oled.fillRect(X - 8, Y, 16, 2, SSD1306_WHITE); break;
  case M_O:
    oled.fillCircle(X, Y, 6, SSD1306_WHITE);
    oled.fillCircle(X, Y, 3, SSD1306_BLACK);
    break;
  case M_SMALL_O: oled.fillCircle(X, Y, 3, SSD1306_WHITE); break;
  case M_WAVY: wavy(X, Y, 12, t); break;
  case M_SMIRK:
    oled.drawLine(X - 10, Y + 1, X + 5, Y + 1, SSD1306_WHITE);
    oled.drawLine(X - 10, Y + 2, X + 5, Y + 2, SSD1306_WHITE);
    oled.drawLine(X + 5, Y + 1, X + 11, Y - 4, SSD1306_WHITE);
    oled.drawLine(X + 5, Y + 2, X + 11, Y - 3, SSD1306_WHITE);
    break;
  }
}

// Talking: the mouth opens with the voice, keeping the emotion's shape.
static void drawMouthTalking(uint8_t m, float open, uint32_t t) {
  const int X = MOUTH_X, Y = MOUTH_Y;
  if (open < 0.12f) { // between words: closed
    drawMouthResting(m, t);
    return;
  }
  int h = 3 + (int)(open * 9); // 3..12 px
  switch (m) {
  case M_SMILE_SM: case M_SMILE: case M_BIG_SMILE: case M_SMIRK: { // D shape
    int w = 22;
    oled.fillRoundRect(X - w / 2, Y - 4, w, h + 2, min(8, (h + 2) / 2), SSD1306_WHITE);
    oled.fillRect(X - w / 2, Y - 4, w, 2, SSD1306_WHITE);
    break;
  }
  case M_FROWN: case M_WAVY: { // upside-down D
    int w = 18;
    oled.fillRoundRect(X - w / 2, Y + 4 - h, w, h, min(7, h / 2), SSD1306_WHITE);
    oled.fillRect(X - w / 2, Y + 2, w, 2, SSD1306_WHITE);
    break;
  }
  case M_GRIN: case M_TEETH: // teeth part as it talks
    teeth(X - 13, Y - 3 - h / 2, 26, 6 + h, h / 2);
    break;
  default: { // O-ish
    int w = 8 + (int)(open * 6);
    oled.fillRoundRect(X - w / 2, Y - h / 2, w, h, min(w, h) / 2, SSD1306_WHITE);
    break;
  }
  }
}

// ---------------------------------------------------------------- extras ----
static void heart(int x, int y) {
  oled.fillCircle(x - 2, y, 2, SSD1306_WHITE);
  oled.fillCircle(x + 2, y, 2, SSD1306_WHITE);
  oled.fillTriangle(x - 4, y + 1, x + 4, y + 1, x, y + 6, SSD1306_WHITE);
}

static void tear(int x, int y) {
  oled.fillCircle(x, y, 2, SSD1306_WHITE);
  oled.fillTriangle(x - 2, y, x + 2, y, x, y - 4, SSD1306_WHITE);
}

static void drawExtras(uint16_t x, uint32_t t) {
  oled.setTextColor(SSD1306_WHITE);
  if (x & X_TEARS) { // falling from the outer corner of each eye
    int phase = (t / 35) % 26;
    int yL = eyes.eyeLy + eyes.eyeLheightCurrent + phase;
    int yR = eyes.eyeRy + eyes.eyeRheightCurrent + (phase + 13) % 26;
    tear(eyes.eyeLx + 3, yL);
    tear(eyes.eyeRx + eyes.eyeRwidthCurrent - 3, yR);
  }
  if (x & X_BLUSH) { // "///" under each eye
    int y = min(eyes.eyeLy + eyes.eyeLheightDefault + 2, EYE_AREA_H);
    int cl = eyes.eyeLx + eyes.eyeLwidthCurrent / 2;
    int cr = eyes.eyeRx + eyes.eyeRwidthCurrent / 2;
    for (int i = -1; i <= 1; i++) {
      oled.drawLine(cl + i * 4 - 1, y + 3, cl + i * 4 + 2, y - 1, SSD1306_WHITE);
      oled.drawLine(cr + i * 4 - 1, y + 3, cr + i * 4 + 2, y - 1, SSD1306_WHITE);
    }
  }
  if (x & X_HEARTS) { // floating up both sides
    for (int k = 0; k < 2; k++) {
      int y = 63 - (int)((t / 30 + k * 35) % 72);
      int sway = (int)(2 * sinf(t / 300.0f + k));
      heart(k ? 120 + sway : 7 + sway, y);
    }
  }
  if (x & X_ZZZ) { // z, z, Z appearing one by one
    int n = (t / 500) % 4;
    oled.setTextSize(1);
    if (n > 0) { oled.setCursor(100, 34); oled.print('z'); }
    if (n > 1) { oled.setCursor(108, 24); oled.print('z'); }
    if (n > 2) { oled.setTextSize(2); oled.setCursor(114, 6); oled.print('Z'); }
  }
  if (x & X_QUESTION) {
    oled.setTextSize(2);
    oled.setCursor(114, 2 + (t / 300) % 2 * 2);
    oled.print('?');
  }
  if (x & X_EXCLAIM) {
    oled.setTextSize(2);
    oled.setCursor((x & X_QUESTION) ? 2 : 116, 2 + (t / 150) % 2);
    oled.print('!');
  }
  if (x & X_VEIN) { // pulsing anger mark, top right
    int cx = 117, cy = 9, s = 5 + (t / 200) % 2;
    for (int sx = -1; sx <= 1; sx += 2)
      for (int sy = -1; sy <= 1; sy += 2)
        for (int th = 0; th < 2; th++) {
          oled.drawLine(cx + sx * (2 + th), cy + sy * s, cx + sx * (2 + th), cy + sy * 2, SSD1306_WHITE);
          oled.drawLine(cx + sx * 2, cy + sy * (2 + th), cx + sx * s, cy + sy * (2 + th), SSD1306_WHITE);
        }
  }
  if (x & X_STEAM) { // puffs rising from the sides
    for (int k = 0; k < 2; k++) {
      int p = (t / 40 + k * 10) % 22;
      int r = 3 - p / 8;
      if (r > 0)
        oled.fillCircle(k ? 124 : 3, 44 - p, r, SSD1306_WHITE);
    }
  }
  if (x & X_SPARKLE) { // twinkles in the corners
    const int pts[4][2] = {{5, 5}, {122, 26}, {7, 40}, {120, 44}};
    for (int i = 0; i < 4; i++)
      if ((t / 150 + i * 3) % 8 < 3) {
        oled.drawFastHLine(pts[i][0] - 2, pts[i][1], 5, SSD1306_WHITE);
        oled.drawFastVLine(pts[i][0], pts[i][1] - 2, 5, SSD1306_WHITE);
      }
  }
  if (x & X_DOTS) { // thinking "..."
    int n = (t / 350) % 4;
    for (int i = 0; i < n; i++)
      oled.fillCircle(MOUTH_X + 16 + i * 6, MOUTH_Y + 1, 1, SSD1306_WHITE);
  }
  if (x & X_DROP) { // blinking water drop: "water me"
    if ((t / 600) % 2 == 0) {
      oled.fillCircle(118, 13, 4, SSD1306_WHITE);
      oled.fillTriangle(114, 12, 122, 12, 118, 3, SSD1306_WHITE);
    }
  }
  if (x & X_WAVES) { // sound arriving at both sides
    int n = (t / 250) % 3;
    for (int i = 0; i <= n; i++) {
      oled.drawCircleHelper(12, 24, 3 + i * 4, 0x1 | 0x8, SSD1306_WHITE);
      oled.drawCircleHelper(115, 24, 3 + i * 4, 0x2 | 0x4, SSD1306_WHITE);
    }
  }
}

static void drawOverlay() {
  if (!shown)
    return;
  uint32_t t = millis();
  if (activity == ACT_SPEAKING) {
    float target;
    if (t - talkLevelAt < 300) { // real loudness from the audio
      target = talkLevel / 255.0f;
    } else { // no loudness available (Wi-Fi mode): flap like speech
      static uint32_t next = 0;
      static float flap = 0;
      if (t >= next) {
        flap = random(100) < 20 ? 0 : random(35, 100) / 100.0f;
        next = t + random(80, 160);
      }
      target = flap;
    }
    mouthOpen += (target - mouthOpen) * 0.6f;
    drawMouthTalking(shown->mouth, mouthOpen, t);
  } else {
    mouthOpen = 0;
    drawMouthResting(shown->mouth, t);
  }
  drawExtras(shown->extras, t);
}

// ------------------------------------------------------------- mood light ---
static void moodLight(const Expression &f, uint32_t t) {
#if LED_ENABLED
  static uint32_t lastWrite = 0;
  static uint8_t lr = 1, lg = 1, lb = 1;
  if (t - lastWrite < 20)
    return;
  lastWrite = t;

  float r = f.r, g = f.g, b = f.b, k;
  switch (f.light) {
  case L_BREATHE: k = 0.35f + 0.65f * (0.5f - 0.5f * cosf(t * TWO_PI / 3000)); break;
  case L_SLOW: k = 0.15f + 0.85f * (0.5f - 0.5f * cosf(t * TWO_PI / 6000)); break;
  case L_PULSE: k = 0.2f + 0.8f * (0.5f - 0.5f * cosf(t * TWO_PI / 900)); break;
  case L_FLICKER: k = random(25, 100) / 100.0f; break;
  case L_HEARTBEAT: {
    uint32_t p = t % 1200;
    k = p < 120 ? 1 : p < 240 ? 0.3f : p < 360 ? 0.9f : 0.12f;
    break;
  }
  case L_RAINBOW: { // hue wheel
    float hue = (t / 6) % 360 / 60.0f;
    float xx = 1 - fabsf(fmodf(hue, 2) - 1);
    int sector = (int)hue;
    float rgb[6][3] = {{1, xx, 0}, {xx, 1, 0}, {0, 1, xx}, {0, xx, 1}, {xx, 0, 1}, {1, 0, xx}};
    r = 255 * rgb[sector][0], g = 255 * rgb[sector][1], b = 255 * rgb[sector][2];
    k = 1;
    break;
  }
  default: k = 1;
  }
  if (activity == ACT_SPEAKING) // glow with the voice
    k *= 0.4f + 0.6f * mouthOpen;

  float scale = k * LED_BRIGHTNESS / 255.0f;
  uint8_t nr = r * scale, ng = g * scale, nb = b * scale;
  if (nr != lr || ng != lg || nb != lb) {
    rgbLedWrite(LED_PIN, nr, ng, nb);
    lr = nr, lg = ng, lb = nb;
  }
#endif
}

// ------------------------------------------------------------------- api ----
void lcdSetup() {
  oledOk = oled.begin(SSD1306_SWITCHCAPVCC, 0x3D);
  Serial.printf("OLED:   %s\n", oledOk ? "OK" : "NOT FOUND");
  if (!oledOk)
    return;

  eyes.begin(128, EYE_AREA_H, 50); // eyes use the top part; the mouth goes below
  eyes.setPosition(DEFAULT);
  eyes.setAutoblinker(ON, 3, 2); // blink every ~3s (+/- 2s)
}

void lcdLoop() {
  uint32_t now = millis();

  // which face should be showing?
  int want;
  switch (activity) {
  case ACT_SPEAKING: want = speakFace; break;
  case ACT_LISTENING: want = faceIndex("listening"); break;
  case ACT_THINKING: want = faceIndex("thinking"); break;
  default:
    want = (holdFace >= 0 && (int32_t)(holdUntil - now) > 0) ? holdFace : envFace;
  }
  const Expression *f = &FACES[want];

  if (f != shown) {
    shown = f;
    lastAnim = now;
    if (oledOk)
      applyFace(*f);
  }
  if (oledOk && f->anim != A_NONE && now - lastAnim >= f->animEvery) {
    lastAnim = now;
    if (f->anim == A_LAUGH) eyes.anim_laugh();
    else if (f->anim == A_CONFUSED) eyes.anim_confused();
    else eyes.blink();
  }

  if (oledOk)
    eyes.update(); // draws a frame when it's time (eyes, then drawOverlay)
  moodLight(*f, now);
}

void lcdShowMood(const SensorReading &r) {
  const char *env;
  bool haveTemp = !isnan(r.tempC), haveLux = !isnan(r.lux);
  if (r.moisture >= 0 && r.moisture < DRY_THRESHOLD)
    env = "thirsty";
  else if (haveTemp && r.tempC > HOT_C)
    env = "hot";
  else if (haveTemp && r.tempC < COLD_C)
    env = "cold";
  else if (r.moisture > SOGGY)
    env = "soggy";
  else if (haveLux && r.lux < DARK_LUX)
    env = "sleepy";
  else if (r.moisture < 0 && !haveTemp && !haveLux)
    env = "neutral"; // no sensors working
  else
    env = "content";

  int i = faceIndex(env);
  if (i != envFace) {
    envFace = i;
    Serial.printf("face: %s\n", env);
  }
}
