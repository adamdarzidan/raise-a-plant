# Digital Pot

# Adam Darzidan and Evelyn Shen

# Used Claude Code for many parts of the serverside coding and the firmware

# This readme was made by Claude

# Code commented out by AI for readability too.

EE-250 project: smart plant pots that sense their environment, show a face, and **talk**. Press a button, say something, and the plant answers out loud in its own personality, with an animated face and mood light to match. Several pots share one server. Each pot has its own personality, voice and memory. They can chat with each other and speak up on their own when something big happens, like being watered.

```
 ┌───────────── pot (ESP32-S3) ──────────────┐        ┌──────────── computer ────────────────────────┐
 │ sensors ─┐                                │  MQTT  │ mosquitto ── server (Node/TS, :4000)         │
 │ mic ─────┼─ firmware ── Wi-Fi ────────────┼────────┼─▶ readings, events, commands                 │
 │ button ──┘    │   ▲                       │  HTTP  │   ├─ whisper.cpp   speech → text             │
 │ OLED face ◀───┤   │                       │◀──────▶│   ├─ Claude        reply + emotion           │
 │ RGB LED  ◀────┤   │                       │        │   ├─ Kokoro        text → speech (MP3)       │
 │ speaker  ◀────┘   └── (or USB cable) ─────┼──┐     │   └─ SQLite        readings, pots, memory    │
 └───────────────────────────────────────────┘  │     │ dashboard (Next.js, :3000) ── talks to :4000 │
                                                 └────▶ serial bridge (cable mode only)              │
                                                       └──────────────────────────────────────────────┘
```

---

## Contents

1. [Features](#features)
2. [Hardware and wiring](#hardware-and-wiring)
3. [Software and libraries](#software-and-libraries)
4. [Setup](#setup)
5. [Running it](#running-it)
6. [How it works](#how-it-works)
7. [Settings you can change](#settings-you-can-change)
8. [Interfaces: MQTT, HTTP API, serial](#interfaces)
9. [File-by-file guide](#file-by-file-guide)
10. [Troubleshooting](#troubleshooting)

---

## Features

**On each pot**

- Reads air temperature and humidity, light level, soil moisture and soil temperature every 2 s, and reports them every 10 s.
- **Animated face** on a 128×64 OLED with eyes, a mouth and extras: tears, blush, hearts, zzz, ?, !, anger marks, steam, sparkles, sweat and shivering.
  - **Resting face** follows the environment: thirsty, hot, cold, overwatered, asleep in the dark, or content.
  - **While talking** it shows the emotion Claude picked for the reply (17 emotions). The mouth moves with the voice, then the face goes back to normal.
- **Mood light**: the board's RGB LED glows in the emotion's colour and pattern. Angry is pulsing red, furious flickers red, love is a pink heartbeat, excited is a rainbow, sad is blue.
- **Push to talk**: press the button and speak. Recording stops by itself when you go quiet.
- **Real conversations**: if the plant asks you something, its mic reopens by itself for your answer. Claude decides when the conversation is over.
- **Interrupt any time**: pressing the button while a plant is talking makes it stop and listen.

**On the server**

- Speech-to-text (whisper.cpp), the reply (Claude), and a natural voice (Kokoro, local).
- **Per-pot personality**: 10 presets (Evil villain, Furious, Sunshine, Gloomy, Nervous wreck, Grumpy grandpa, Zen master, Diva, Pirate, Shakespearean), or write your own.
- **Per-pot voice**: 12 Kokoro voices. Pots get different ones automatically.
- **Per-pot memory** of past conversations, capped at 16 KB per pot (about 100 exchanges). The oldest are forgotten first.
- **Self-knowledge**: each plant knows its name, its current readings, its last 24 hours (lows, highs, averages) and when it was last watered. It only brings these up when relevant.
- **Plant-to-plant chit-chat**: two pots talk back and forth, one line at a time, until one of them wraps it up. Start one from the dashboard, or let them chat every N minutes.
- **Speaking up on its own**: when a sensor changes a lot (watered, lights on or off, big temperature swings), the plant comments out loud.
- **One voice at a time**: the server decides who may talk. A human talking to any pot stops plant chats, and every other pot goes quiet and looks over.
- New pots are found automatically over MQTT. The same firmware runs on every pot, and each pot gets its ID from its chip.

**Dashboard** (retro pixel-game style)

- A tab ("party member") per pot showing online status and a mini portrait.
- A character card with a pixel pot that mirrors the real pot's face and mood light, plus its level (days alive), mood and memory bar.
- Sensors as game widgets:
  - moisture as water-drop "hearts"
  - light as a sky window (day and night)
  - air temperature as a heat strip
  - humidity as a rain cloud
  - soil temperature as a worm in the dirt
- Settings as a character-select screen: name, voice cartridge, and a personality "class" grid or a custom prompt.
- A quest log of the plant's memory, with a box to type to it.
- Plant chat as a cutscene, plus switches for auto chats and auto comments.
- **Analytics tab** (STATUS / ANALYTICS under the plant tabs):
  - a "needs water in…" countdown
  - two weeks of moisture with the waterings marked, the trend line, the model's forecast and the thirsty line
  - light hours, temperature range and thirsty hours per day
  - the trained models with their scores
  - buttons to make up test data
- **Personalize** page: theme presets, recolour anything, and switch scanlines, the backdrop pattern and animations on or off. A secret on that page opens the UI kit.

---

## Hardware and wiring

Per pot:

| Part                                    | Notes                                              |
| --------------------------------------- | -------------------------------------------------- |
| ESP32-S3-DevKitC-1, N16R8               | 16 MB flash, 8 MB PSRAM (needed for audio buffers) |
| AHT20                                   | air temperature + humidity, I²C 0x38               |
| BH1750                                  | light, I²C 0x23                                    |
| Adafruit STEMMA soil sensor (seesaw)    | soil moisture + temperature, I²C 0x36              |
| SSD1306 OLED 128×64                     | the face, I²C **0x3D**                             |
| ICS-43434 I²S microphone                |                                                    |
| MAX98357A I²S amplifier + small speaker |                                                    |
| Push button                             | talk button                                        |

| Signal               | ESP32-S3 pin                | Connects to                                                                                                       |
| -------------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| I²C SDA / SCL        | GPIO 8 / GPIO 9             | all four I²C boards (3V3 + GND too)                                                                               |
| Mic BCLK / WS / DATA | GPIO 4 / GPIO 6 / GPIO 5    | ICS-43434 SCK / WS / SD. **SEL → GND** (left channel), VDD → 3V3                                                  |
| Amp BCLK / LRC / DIN | GPIO 15 / GPIO 16 / GPIO 17 | MAX98357A. **VIN → 5V, SD → 3V3** (otherwise the amp stays off), GAIN unconnected, speaker on the + / − terminals |
| Talk button          | GPIO 7                      | other leg to GND (uses the internal pull-up)                                                                      |
| Mood light           | onboard RGB LED             | GPIO 48 on board v1.0, GPIO 38 on v1.1 (see `LED_PIN`)                                                            |

The mic runs at 48 kHz internally. The ICS-43434 outputs silence below about 48 kHz, so the firmware averages it down to 16 kHz for speech-to-text.

---

## Software and libraries

### Tools to install on the computer (macOS / Homebrew)

| Tool                             | Why                                                                | Install                                                |
| -------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------ |
| Node.js 20+ (built with 24)      | server + dashboard                                                 | `brew install node`                                    |
| PlatformIO Core                  | builds/uploads firmware; its bundled Python runs the serial bridge | `brew install platformio` or the VS Code extension     |
| Mosquitto                        | MQTT broker (`mosquitto`, `mosquitto_pub`, `mosquitto_sub`)        | `brew install mosquitto`                               |
| ffmpeg                           | converts the voice to MP3 (and to raw PCM for cable mode)          | `brew install ffmpeg`                                  |
| whisper.cpp                      | local speech-to-text (`whisper-cli`)                               | `brew install whisper-cpp`                             |
| Whisper model `ggml-base.en.bin` | the speech-to-text model (~150 MB)                                 | see [Setup](#setup)                                    |
| Anthropic API key                | Claude replies                                                     | [console.anthropic.com](https://console.anthropic.com) |

### Firmware libraries (`firmware/platformio.ini`, installed automatically)

| Library                                                         | Used for                                                                                           |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Arduino core for ESP32 (pioarduino platform, Arduino-ESP32 3.x) | Wi-Fi, I²S (`ESP_I2S`), FreeRTOS tasks, `rgbLedWrite`, mDNS, HTTP client, LittleFS, mbedTLS base64 |
| Adafruit AHTX0                                                  | AHT20 temperature/humidity                                                                         |
| BH1750 (claws)                                                  | light sensor                                                                                       |
| Adafruit seesaw                                                 | soil moisture/temperature                                                                          |
| Adafruit SSD1306 + Adafruit GFX                                 | OLED drawing                                                                                       |
| FluxGarage RoboEyes                                             | animated eyes (the firmware adds the mouth and extras on top)                                      |
| ESP32-audioI2S (schreibfaul1)                                   | streams MP3 replies from the server in Wi-Fi mode                                                  |
| PubSubClient                                                    | MQTT client                                                                                        |
| ArduinoJson                                                     | JSON for MQTT and HTTP                                                                             |

### Server packages (`server/package.json`)

| Package                                               | Used for                                                                                 |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `express`, `cors`                                     | HTTP API on port 4000                                                                    |
| `mqtt`                                                | talks to the broker                                                                      |
| `better-sqlite3`                                      | database (`server/pot.db`)                                                               |
| `@anthropic-ai/sdk`                                   | Claude (model `claude-opus-5-5`, structured JSON output)                                 |
| `kokoro-js`                                           | Kokoro-82M text-to-speech, run locally (fp32, CPU)                                       |
| `dotenv`                                              | loads `server/.env`                                                                      |
| `ws`                                                  | listed in `package.json` but not imported by the server code (left over; safe to remove) |
| `tsx`, `typescript`, `concurrently`, `@types/*` (dev) | run TypeScript, run several processes together                                           |

### Dashboard packages (`dashboard/package.json`)

| Package                                            | Used for                                          |
| -------------------------------------------------- | ------------------------------------------------- |
| `next` 16, `react` 19                              | the web app (App Router)                          |
| `tailwindcss` 4 + `@tailwindcss/turbopack`         | styling                                           |
| `next/font/google`                                 | pixel fonts: Press Start 2P, Pixelify Sans, VT323 |
| `eslint`, `eslint-config-next`, `typescript` (dev) | checks                                            |

### Bridge script (Python)

`firmware/scripts/serial_log.py` needs **pyserial**, which already comes with PlatformIO's Python (`~/.platformio/penv/bin/python`). The npm scripts use that Python.

---

## Setup

```bash
# 1. tools
brew install node mosquitto ffmpeg whisper-cpp platformio

# 2. packages
cd digital-pot
npm install                  # root: concurrently (runs everything together)
npm install --prefix server
npm install --prefix dashboard

# 3. speech-to-text model
mkdir -p server/models
curl -L -o server/models/ggml-base.en.bin \
  https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin

# 4. Claude API key (server/.env is git-ignored; never commit it)
echo 'ANTHROPIC_API_KEY=sk-ant-...' > server/.env
# optional: ~2x faster replies at a higher price
# echo 'CLAUDE_FAST=1' >> server/.env
```

The first time the server starts, Kokoro downloads its voice model (about 300 MB) from Hugging Face and caches it. After that it loads in under a second.

---

## Running it

All commands run from `digital-pot/`:

| Command                                                          | What it starts                                                                                        |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `npm run dev:cable`                                              | broker + server + dashboard + **uploads cable firmware** to the pot on USB and runs the serial bridge |
| `npm run dev`                                                    | broker + server + dashboard + uploads **Wi-Fi** firmware to the pot on USB and shows its log          |
| `npm run dev:noplant`                                            | broker + server + dashboard only (use this once the Wi-Fi pots are flashed)                           |
| `npm run plant` / `npm run plant:cable`                          | just upload firmware (Wi-Fi / cable) and show the pot's log                                           |
| `npm run broker` / `server` / `dashboard`                        | one piece on its own                                                                                  |
| `npm run simulate` (`-- 30` for 30 days, `-- --clear` to remove) | makes up 21 days of test readings for every pot, for the analytics tab                                |

Then open **http://localhost:3000**.

### Cable mode (one pot, no Wi-Fi needed)

Plug the pot in over USB and run `npm run dev:cable`. Everything goes over the cable at 750 000 baud:

- readings and events go up to the bridge, which publishes them to MQTT
- recordings go up as base64
- reply audio comes back down as raw PCM

To the server, the cable pot looks like any other pot, so personalities, memory, plant chat lines and auto comments all work.

### Wi-Fi mode (2–3 pots)

1. Put the computer and all pots on the same **2.4 GHz** network. The ESP32 can't see 5 GHz, so on an iPhone hotspot turn on "Maximize Compatibility".
2. In `firmware/src/mqtt_client.cpp`, set `WIFI_SSID` / `WIFI_PASS`. Set `SERVER_NAME` to the computer's name plus `.local` (find it with `scutil --get LocalHostName`), or to its IP address.
3. Flash each pot once: plug it in and run `npm run plant` (or `cd firmware && pio run -t upload`). Every pot runs the same firmware and gets its own ID (`pot-xxxxxx`) from its chip.
4. Run `npm run dev:noplant`. Pots appear on the dashboard as they connect.
5. If macOS asks whether `node` may accept incoming connections, click **Allow**.

---

## How it works

### Talking to a plant

1. You press the button. The pot shows its listening face and tells the server (`event: listening`). The server tells every other pot to stop and listen.
2. The mic records until about 0.8 s of silence (max 10 s). The voice-activity detection uses a running noise floor, with 300 ms pre-roll and trailing silence trimmed.
3. The recording goes to the server: a WAV over HTTP in Wi-Fi mode, or a base64 line through the bridge in cable mode.
4. Server: **whisper.cpp** turns the speech into text (~0.3 s).
5. **Claude** gets:
   - the personality and fixed rules
   - the plant's memory
   - its name, current readings, 24-hour stats and the time
   - what you said

   It replies with JSON `{ say, emotion, keep_talking }` (~1.5 s, or ~0.7 s with `CLAUDE_FAST`).

6. **Kokoro** speaks it in the pot's voice (~0.7 s), and ffmpeg turns that into MP3.
7. The pot plays it while showing the emotion, with the mouth following the audio. If `keep_talking` is true, the mic reopens for 6 s for your answer.

Over 3 minutes of quiet counts as a new conversation. Past about 8 exchanges, the plant is told to wrap up.

### Plant chats

`server/src/chatter/` picks two pots and writes one line at a time with Claude. Each plant only knows what the other one said. The server sends each line to its pot (`play` command) and waits for that pot's `done` event before the next line plays. While one line plays, the next one is already being written, so there are no long gaps. A chat ends when a plant says so (`keep_talking: false`) or after 8 lines.

### One voice at a time

The server tracks who is talking:

- A human event (button, voice message or typed message) stops any plant chat and sends `stop` to every other pot.
- Plant chats don't start within 2 minutes of a human talking, or while a plant is making a remark.
- The button on a pot always interrupts whatever that pot is saying.

### Speaking up about big changes

`server/src/reactions/` keeps a baseline per pot and sensor. When a reading moves past a threshold for two readings in a row, the plant comments and the baseline moves to the new value. A single glitchy reading doesn't count.

| Sensor           | Counts as a big change                              |
| ---------------- | --------------------------------------------------- |
| Soil moisture    | ±300 (e.g. being watered)                           |
| Air temperature  | ±5 °C                                               |
| Humidity         | ±20 %                                               |
| Light            | ±150 lux **and** 8× brighter/darker (lights on/off) |
| Soil temperature | ±4 °C                                               |

There's at most one remark per pot every 10 minutes, and never while someone is talking. If the plant asks you something, its mic opens afterwards. You can switch this off on the dashboard.

### Watering prediction (analytics)

`server/src/analytics/` trains two **linear regression** models for each pot. The math is plain least squares (normal equations, written in `regression.ts`, no libraries).

1. **Trend line:** moisture against time since the last watering. Where the line crosses the thirsty line (400) is when the plant needs water.
2. **Drying-speed model:** `rate = b0 + b1·temp + b2·humidity + b3·lux + b4·moisture`, where rate is moisture lost per hour.
   - Each training sample is one 4-hour stretch with no watering in it. The rate is the slope of a line through those readings, which smooths out sensor noise.
   - It trains on the oldest 80 % of the history and is tested on the newest 20 % (R² and average error), then retrained on all of it.
   - To predict, it steps forward 10 minutes at a time using the pot's average conditions at each hour of the day over the last week. That way it knows the soil dries faster on a sunny afternoon than at night.

The prediction uses model 2 if its test R² is at least 0.25, otherwise model 1.

- **When it trains:** at server start, then every 10 minutes, or right away with RETRAIN NOW.
- **Where models are kept:** in the `models` table.
- **How waterings are found:** moisture rising 250 or more within 30 minutes.

**Test data:** `npm run simulate`, or GENERATE TEST DATA on the tab, makes up 3 weeks of readings every 10 minutes, about 3,000 rows per pot. It includes:

- day and night temperature swings and daily weather
- sunlight (each pot gets a different spot: a sunny windowsill, a shady bookshelf or a bright desk)
- evening lamps
- soil that dries faster when it's warm, bright or dry
- a human who waters when the plant gets dry and sometimes forgets

These rows have `simulated = 1`. While a pot has test data, its analytics use only that; otherwise they use its real readings. Test data never reaches what the plants know or say. On the made-up data, the drying-speed model scores test R² of about 0.8 (sunny pot) and 0.5 (shady pot).

### Memory

SQLite table `memory`: one row per exchange (`heard`, `reply`, `emotion`, `with_who`).

| `with_who`  | Meaning                 |
| ----------- | ----------------------- |
| `NULL`      | a human                 |
| `"sensors"` | a remark about a change |
| a pot ID    | a chat with that plant  |

Each pot is capped at 16 KB of text, and the oldest rows are dropped first. All of it goes to Claude as conversation history, with notes where new conversations began.

### Faces

`firmware/src/lcd.cpp` has a table of expressions. Each one sets:

- RoboEyes eyelids, eye size, roundness and gaze
- shiver, sweat, and a repeating animation (laugh / confused / blink)
- mouth shape and extras
- LED colour and pattern

The face shown is chosen by priority: speaking (Claude's emotion), then listening / thinking, then a short linger or dashboard preview, then the environment face. Other tasks only leave requests (`lcdSpeaking`, `lcdTalkLevel`, ...) that `lcdLoop()` applies, so it's thread-safe.

---

## Settings you can change

| Where                                                     | Setting                                                                                           | Default                        |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------ |
| `server/.env`                                             | `ANTHROPIC_API_KEY`, `CLAUDE_FAST=1`                                                              | key required, fast off         |
| `server/src/ai/index.ts`                                  | `CONVERSATION_GAP_MS`, `LONG_CONVERSATION`, reply rules, model                                    | 3 min, 8, `claude-opus-5-5`    |
| `server/src/ai/personalities.ts`                          | the preset personalities                                                                          | 10 presets                     |
| `server/src/db/memory.ts`                                 | `MEMORY_LIMIT_BYTES`                                                                              | 16 KB per pot                  |
| `server/src/voice/voices.ts`                              | voice list / default voice                                                                        | 12 voices, `bm_lewis`          |
| `server/src/chatter/index.ts`                             | `MAX_LINES`, `HUMAN_QUIET_MS`                                                                     | 8 lines, 2 min                 |
| `server/src/reactions/index.ts`                           | `SENSOR_THRESHOLDS`, `COOLDOWN_MS`                                                                | table above, 10 min            |
| `server/src/analytics/index.ts`                           | `DRY_THRESHOLD`, `WATER_JUMP`, `RETRAIN_MS`, `HISTORY_DAYS`                                       | 400, 250, 10 min, 30 days      |
| Dashboard                                                 | name, personality, voice per pot; auto chats; auto comments; theme                                |                                |
| `firmware/src/mqtt_client.cpp`                            | `WIFI_SSID`, `WIFI_PASS`, `SERVER_NAME`, `POT_ID_OVERRIDE`                                        |                                |
| `firmware/src/lcd.h` / `lcd.cpp`                          | `DRY_THRESHOLD`, `HOT_C`, `COLD_C`, `SOGGY`, `DARK_LUX`, `LED_PIN`, `LED_BRIGHTNESS`, faces table | 400, 30 °C, 15 °C, 1800, 5 lux |
| `firmware/src/mic.cpp`                                    | silence to stop, max length, sensitivity                                                          | 800 ms, 10 s                   |
| `firmware/src/voice.cpp`                                  | `FOLLOW_UP_WAIT_MS`                                                                               | 6 s                            |
| `firmware/src/speaker.h`                                  | `SPK_VOLUME` (0–21), `SPK_CHIME`                                                                  |                                |
| `firmware/src/main.cpp`, `package.json`, `platformio.ini` | cable baud (keep all three equal)                                                                 | 750000                         |

---

## Interfaces

### MQTT topics (broker on port 1883, `server/mqtt.config`)

| Topic                 | Direction                          | Payload                                                                                                                   |
| --------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `pots/<id>/telemetry` | pot → server                       | `{"temp":22.4,"humidity":40,"lux":300,"moisture":900,"soilTemp":21}` (missing sensors left out)                           |
| `pots/<id>/status`    | pot → server (retained, last will) | `online` / `offline`                                                                                                      |
| `pots/<id>/event`     | pot → server                       | `{"type":"listening"}`, `{"type":"done\|interrupted\|busy","id":"ab12"}`                                                  |
| `pots/<id>/cmd`       | server → pot                       | `{"play":"/audio/x.mp3","emotion":"happy","id":"ab12","listen":true}`, `{"stop":true}`, `{"emotion":"curious","ms":4000}` |

### HTTP API (server, port 4000)

| Method & path                                 | What it does                                                         |
| --------------------------------------------- | -------------------------------------------------------------------- |
| `GET /api/pots`                               | all pots + presets, voices, emotions, memory limit                   |
| `GET /api/pots/:id`                           | one pot                                                              |
| `PUT /api/pots/:id`                           | `{ name?, preset?, customPersonality?, voice? }`                     |
| `DELETE /api/pots/:id`                        | forget a pot (and its readings and memory)                           |
| `GET /api/pots/:id/latest`                    | latest reading                                                       |
| `GET /api/pots/:id/readings?since=<ms>`       | readings (default: last 24 h)                                        |
| `GET /api/pots/:id/memory`, `DELETE …/memory` | read / clear memory                                                  |
| `POST /api/pots/:id/chat`                     | `{ text }` → typed conversation (no audio)                           |
| `POST /api/pots/:id/voice`                    | body: WAV (`audio/wav`) → `{ heard, reply, emotion, listen, audio }` |
| `GET /audio/<file>.mp3`                       | generated speech (deleted after 1 h)                                 |
| `GET /api/pots/:id/analytics` (`?retrain=1`)  | watering prediction, both models, history series, daily stats        |
| `POST /api/pots/:id/analytics/simulate`       | `{ days? }` → make up test readings for this pot and retrain         |
| `DELETE /api/pots/:id/analytics/simulate`     | remove this pot's test readings                                      |
| `GET /api/chatter`                            | current/last plant chat + settings                                   |
| `POST /api/chatter/start`                     | `{ a, b }` two pot ids                                               |
| `POST /api/chatter/stop`                      | stop the chat                                                        |
| `PUT /api/chatter/settings`                   | `{ auto?, everyMin?, remarks? }`                                     |

### Cable-mode serial protocol (750 000 baud)

**Pot → computer**, one text line each:

- `TELEMETRY <id> <json>`: the bridge publishes it to `pots/<id>/telemetry`.
- `EVENT <id> <json>`: the bridge publishes it to `pots/<id>/event`.
- `VOICE <id> <base64 WAV>`: the bridge POSTs it to `/api/pots/<id>/voice`.
- Everything else is log output.

**Computer → pot**, as a binary packet:

1. `"PCM3"`
2. 1 byte of flags (bit 0 = open the mic afterwards)
3. 1 byte length + the emotion name
4. 1 byte length + the line id (empty for replies to you)
5. a 4-byte little-endian length + the raw 16 kHz 16-bit mono samples
6. a 4-byte checksum (the sum of the sample bytes)

A length of 0 means the server failed. `"STOP"` sent after a packet cuts a chat line short.

---

## File-by-file guide

### Root

| File           | What it is                                                        |
| -------------- | ----------------------------------------------------------------- |
| `package.json` | the `npm run …` commands that start everything                    |
| `.gitignore`   | keeps out `node_modules`, Whisper models, `.env`, generated audio |
| `README.md`    | this file                                                         |

### `firmware/` (ESP32-S3, PlatformIO, Arduino)

| File                     | What it does                                                                                                                                                                       |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `platformio.ini`         | board, PSRAM/flash setup, libraries; two builds: `esp32s3` (Wi-Fi) and `esp32s3-cable` (`-DUSE_CABLE`)                                                                             |
| `src/main.cpp`           | startup order; main loop: MQTT, face, button (talk / interrupt), sensor reads every 2 s, publish every 10 s                                                                        |
| `src/sensor_data.h/.cpp` | starts I²C, scans the bus, reads AHT20, BH1750 and seesaw into a `SensorReading`                                                                                                   |
| `src/lcd.h/.cpp`         | the face: OLED + RoboEyes, mouth and extras overlay, expressions table, environment moods, RGB mood light; thread-safe request functions                                           |
| `src/mic.h/.cpp`         | I²S mic task: 48→16 kHz, DC blocker, voice detection, pre-roll/tail trimming, recording in PSRAM, WAV building                                                                     |
| `src/speaker.h/.cpp`     | amp output: startup chime, raw PCM playback (cable), MP3 streaming via ESP32-audioI2S (Wi-Fi), stop                                                                                |
| `src/voice.h/.cpp`       | the voice task: send recordings, receive and play replies (streamed over USB in cable mode), follow-up listening, chat lines/remarks from the server, interrupts, `done` events    |
| `src/mqtt_client.h/.cpp` | pot ID from the chip, Wi-Fi (scan, retry), finding the server by name (mDNS), MQTT (telemetry, status + last will, commands, events queue); cable mode prints the same over USB    |
| `scripts/serial_log.py`  | prints the pot's log; with `--bridge` (cable mode) forwards telemetry/events to MQTT, sends recordings to the server, returns replies and chat lines as PCM packets, relays `stop` |

### `server/` (Node + TypeScript)

| File                          | What it does                                                                                                    |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `package.json`                | dependencies; `broker`, `server`, `dev` scripts                                                                 |
| `mqtt.config`                 | Mosquitto: listen on all interfaces, port 1883, no auth (local network only)                                    |
| `.env`                        | your API key (git-ignored)                                                                                      |
| `models/`                     | Whisper model (git-ignored)                                                                                     |
| `audio/`                      | generated MP3 replies, cleaned after 1 h (git-ignored)                                                          |
| `pot.db`                      | SQLite database (created automatically)                                                                         |
| `src/index.ts`                | starts the database, MQTT, API, plant chats, reactions; warms up Kokoro                                         |
| `src/types.ts`                | the `Reading` type sent by pots                                                                                 |
| `src/events.ts`               | in-process event bus: pot events and new readings                                                               |
| `src/db/index.ts`             | opens `pot.db`, runs the schema, adds new columns to older databases                                            |
| `src/db/schema.sql`           | tables: `readings` (with a `simulated` flag), `pots`, `memory`, `settings`, `models`                            |
| `src/db/readings.ts`          | save readings; latest; history; 24-hour stats incl. "last watered"                                              |
| `src/db/pots.ts`              | pot discovery, online status, settings, voice assignment, delete                                                |
| `src/db/memory.ts`            | per-pot memory with the 16 KB cap                                                                               |
| `src/db/settings.ts`          | server-wide settings (auto chats, remarks)                                                                      |
| `src/mqtt/index.ts`           | subscribes to telemetry/status/events, saves readings, `sendCommand()`                                          |
| `src/api/index.ts`            | every HTTP route (see table above); the voice pipeline                                                          |
| `src/ai/index.ts`             | Claude: rules, emotions list, JSON format, history, replies to humans, plant-chat lines, remarks                |
| `src/ai/personalities.ts`     | the preset personalities                                                                                        |
| `src/voice/index.ts`          | whisper.cpp speech-to-text; Kokoro text-to-speech → MP3; old audio cleanup                                      |
| `src/voice/voices.ts`         | the Kokoro voices you can pick                                                                                  |
| `src/chatter/index.ts`        | plant-to-plant chats, auto chats, and the one-voice-at-a-time rules (`humanTalking`, `floorIsFree`, `sayOnPot`) |
| `src/reactions/index.ts`      | watches readings for big changes and makes the plant comment                                                    |
| `src/analytics/index.ts`      | trains the watering models per pot, forecasts, daily stats; retrains every 10 min                               |
| `src/analytics/regression.ts` | linear regression from scratch (least squares, R², error)                                                       |
| `src/analytics/simulate.ts`   | makes up realistic test readings (saved with `simulated = 1`)                                                   |
| `scripts/simulate.ts`         | `npm run simulate`: test data for every pot from the command line                                               |

### `dashboard/` (Next.js 16)

| File                                                 | What it does                                                                                                                                                        |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `next.config.ts`                                     | Tailwind via Turbopack; cache components                                                                                                                            |
| `AGENTS.md`                                          | note for AI coding tools: read Next 16 docs in `node_modules/next/dist/docs` first                                                                                  |
| `app/layout.tsx`                                     | fonts, page shell, the theme boot script (applies saved colours before first paint)                                                                                 |
| `app/globals.css`                                    | the pixel design system: palette (`--color-*`), sprite colour letters (`--px-*`), `px-box` borders, buttons, inputs, stepped animations, scanlines, effect switches |
| `app/page.tsx`                                       | the dashboard: party tabs, STATUS / ANALYTICS tabs (`#analytics` in the address), plant card, sensors, settings, quest log, plant chat                              |
| `app/personalize/page.tsx`                           | theme presets, colour editor, effects, live preview, the secret "?" block                                                                                           |
| `app/kit/page.tsx`                                   | UI kit: every component with sliders and fake data (hidden; reached via the secret)                                                                                 |
| `app/_lib/api.ts`                                    | server URL, types, every API call                                                                                                                                   |
| `app/_lib/mood.ts`                                   | which face a pot shows + mood colours (mirrors the firmware)                                                                                                        |
| `app/_lib/theme.ts`                                  | theme presets, colour list, save/load/apply                                                                                                                         |
| `app/_lib/useTheme.ts`                               | React hook that keeps the theme in sync                                                                                                                             |
| `app/_components/PlantCard.tsx`                      | character sheet: portrait, name, level, mood, memory                                                                                                                |
| `app/_components/Readings.tsx`                       | grid of sensor widgets                                                                                                                                              |
| `app/_components/Personality.tsx`                    | name, voice cartridge, class-select personality, custom prompt                                                                                                      |
| `app/_components/Conversation.tsx`                   | quest log (memory), forget all, type-to-plant box                                                                                                                   |
| `app/_components/PlantChat.tsx`                      | plant chat cutscene, start/stop, auto chats, auto comments switch                                                                                                   |
| `app/_components/pixel/Sprite.tsx`                   | draws pixel art from text maps (one letter per colour)                                                                                                              |
| `app/_components/pixel/sprites.ts`                   | all pixel art: drops, sun, moon, clouds, flame, worm, leaves, pot, class icons…                                                                                     |
| `app/_components/pixel/faces.ts`                     | the pot-screen faces for every emotion/mood                                                                                                                         |
| `app/_components/pixel/PotPortrait.tsx`              | animated pixel plant with face, mood glow and effects                                                                                                               |
| `app/_components/pixel/ui.tsx`                       | `Panel`, `PixelButton`, `Meter`, `Lamp`, `Typewriter`, `Readout`, `useNow`                                                                                          |
| `app/_components/analytics/Analytics.tsx`            | the analytics tab: layout, test-data buttons                                                                                                                        |
| `app/_components/analytics/WaterCountdown.tsx`       | "needs water in…" headline + quick stats                                                                                                                            |
| `app/_components/analytics/MoistureChart.tsx`        | moisture history, trend line, forecast, waterings, hover readout                                                                                                    |
| `app/_components/analytics/DailyBars.tsx`            | per-day bar charts (light, temperature range, thirsty hours)                                                                                                        |
| `app/_components/analytics/ModelCard.tsx`            | the two models: equations, test scores, what dries the soil faster                                                                                                  |
| `app/_components/analytics/format.ts`, `useWidth.ts` | time formatting; chart width tracking                                                                                                                               |
| `app/_components/stats/*.tsx`                        | `Hydration`, `SkyWindow`, `HeatStrip`, `RainCloud`, `SoilWorm` sensor widgets                                                                                       |

---

## Troubleshooting

| Problem                                            | Fix                                                                                                                                                        |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wi-Fi keeps printing dots / "network not found"    | The ESP32 only sees 2.4 GHz. Turn on hotspot "Maximize Compatibility" and keep the hotspot screen open while it connects.                                  |
| `mqtt: can't find "<name>.local"` or MQTT state -2 | The computer isn't on the same network, or the name doesn't resolve. Put its IP in `SERVER_NAME`, and allow `node`/`mosquitto` through the macOS firewall. |
| Mic records silence                                | Mic must run at 48 kHz (it does); check SEL → GND and the three I²S wires.                                                                                 |
| Speaker silent                                     | MAX98357A SD must go to 3V3; VIN to 5V.                                                                                                                    |
| "reply audio was CORRUPTED" / static (cable)       | Lower the baud in `main.cpp`, `package.json` and `platformio.ini` together (e.g. 460800).                                                                  |
| "voice line was garbled" (cable)                   | Same as above: the baud is too high for the wires.                                                                                                         |
| Mood light stays dark                              | Set `LED_PIN` to `38` in `lcd.cpp` (board v1.1).                                                                                                           |
| Dashboard shows "NO SERVER"                        | Start the server (`npm run server`); it must be reachable on port 4000.                                                                                    |
| First reply very slow                              | Kokoro is downloading its model (first run only).                                                                                                          |
| An old pot (e.g. `pot1`) shows offline             | Remove it with "REMOVE THIS PLANT" on its tab.                                                                                                             |

---
