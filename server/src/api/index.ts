import express from "express";
import cors from "cors";
import { getLatestReading, getReadings, getStats } from "../db/readings.js";
import {
  deletePot, getPot, isOnline, listPots, potName, touchPot, updatePotSettings, voiceFor, type PotRow,
} from "../db/pots.js";
import { clearMemory, getMemory, lastExchange, memoryBytes, MEMORY_LIMIT_BYTES, remember } from "../db/memory.js";
import { EMOTIONS, plantReply, type PlantReply } from "../ai/index.js";
import { DEFAULT_PRESET, PRESETS } from "../ai/personalities.js";
import { sendCommand } from "../mqtt/index.js";
import { AUDIO_DIR, speak, transcribe, VOICES } from "../voice/index.js";
import { forgetAnalytics, getAnalytics, train } from "../analytics/index.js";
import { clearSimulated, simulatePot } from "../analytics/simulate.js";
import { chatterState, humanTalking, saveChatterSettings, startChat, stopChat } from "../chatter/index.js";

// What the dashboard gets for each pot
function potJson(pot: PotRow) {
  return {
    id: pot.id,
    name: pot.name,
    preset: pot.preset,
    customPersonality: pot.custom_personality,
    voice: voiceFor(pot),
    online: isOnline(pot),
    lastSeen: pot.last_seen,
    firstSeen: pot.first_seen,
    latest: getLatestReading(pot.id) ?? null,
    memoryBytes: memoryBytes(pot.id),
    lastEmotion: (() => {
      const m = lastExchange(pot.id);
      return m ? { emotion: m.emotion, ts: m.ts } : null;
    })(),
  };
}

// One conversation turn for a pot: personality + memory + sensors -> reply.
async function converse(potId: string, heard: string): Promise<PlantReply> {
  touchPot(potId);
  humanTalking(potId); // everyone else stops and listens
  const pot = getPot(potId)!;
  const names = Object.fromEntries(listPots().map((p) => [p.id, potName(p)]));
  const reply = await plantReply(
    heard,
    { name: pot.name, potId, reading: getLatestReading(potId), stats: getStats(potId) },
    { preset: pot.preset, custom: pot.custom_personality },
    getMemory(potId),
    names,
  );
  remember(potId, heard, reply.say, reply.emotion);
  return reply;
}

export function initApi() {
  const app = express();
  app.use(cors()); // lets the dashboard on :3000 call this on :4000

  // ---- pots ----
  // every pot that has ever connected, plus the personality presets
  app.get("/api/pots", (_req, res) => {
    res.json({
      pots: listPots().map(potJson),
      presets: PRESETS,
      defaultPreset: DEFAULT_PRESET,
      emotions: EMOTIONS,
      voices: VOICES,
      memoryLimitBytes: MEMORY_LIMIT_BYTES,
    });
  });

  app.get("/api/pots/:potId", (req, res) => {
    const pot = getPot(req.params.potId);
    if (!pot) return void res.status(404).json({ error: "no such pot" });
    res.json(potJson(pot));
  });

  // body: { name?, preset?, customPersonality?, voice? }
  app.put("/api/pots/:potId", express.json(), (req, res) => {
    const { name, preset, customPersonality, voice } = req.body ?? {};
    if (voice !== undefined && voice !== null && !VOICES.includes(voice)) {
      return void res.status(400).json({ error: `unknown voice "${voice}"` });
    }
    if (preset !== undefined && preset !== "custom" && !PRESETS.some((p) => p.id === preset)) {
      return void res.status(400).json({ error: `unknown preset "${preset}"` });
    }
    const pot = updatePotSettings(req.params.potId, { name, preset, customPersonality, voice });
    if (!pot) return void res.status(404).json({ error: "no such pot" });
    console.log(`api: ${pot.id} settings saved (personality: ${pot.preset})`);
    res.json(potJson(pot));
  });

  app.delete("/api/pots/:potId", (req, res) => {
    deletePot(req.params.potId);
    res.json({ ok: true });
  });

  // ---- readings ----
  app.get("/api/pots/:potId/latest", (req, res) => {
    res.json(getLatestReading(req.params.potId) ?? null);
  });

  // ?since=<ms>; defaults to the last 24 h
  app.get("/api/pots/:potId/readings", (req, res) => {
    const since = Number(req.query.since) || Date.now() - 24 * 60 * 60 * 1000;
    res.json(getReadings(req.params.potId, since));
  });

  // ---- analytics: watering prediction (src/analytics) ----
  app.get("/api/pots/:potId/analytics", (req, res) => {
    if (!getPot(req.params.potId)) return res.status(404).json({ error: "unknown pot" });
    // ?retrain=1 trains it again right now instead of using the cached model
    res.json(req.query.retrain ? train(req.params.potId) : getAnalytics(req.params.potId));
  });

  // make up test history for this pot ({ days?: number }), then retrain
  app.post("/api/pots/:potId/analytics/simulate", express.json(), (req, res) => {
    const potId = req.params.potId;
    if (!getPot(potId)) return res.status(404).json({ error: "unknown pot" });
    const days = Math.min(60, Math.max(3, Number(req.body?.days) || 21));
    const place = listPots().findIndex((p) => p.id === potId);
    const made = simulatePot(potId, Math.max(0, place), days);
    console.log(`analytics: made ${made.rows} test readings for ${potId} (${made.place})`);
    res.json({ ...made, analytics: train(potId) });
  });

  // remove the test history again (back to real readings)
  app.delete("/api/pots/:potId/analytics/simulate", (req, res) => {
    const removed = clearSimulated(req.params.potId);
    forgetAnalytics(req.params.potId);
    res.json({ removed, analytics: train(req.params.potId) });
  });

  // ---- memory ----
  app.get("/api/pots/:potId/memory", (req, res) => {
    res.json(getMemory(req.params.potId));
  });

  app.delete("/api/pots/:potId/memory", (req, res) => {
    clearMemory(req.params.potId);
    res.json({ ok: true });
  });

  // ---- talking ----
  // Type to a plant from the dashboard (no audio). The reply is remembered
  // like a spoken one, and a Wi-Fi pot shows the emotion on its face.
  app.post("/api/pots/:potId/chat", express.json(), async (req, res) => {
    const text = String(req.body?.text ?? "").trim();
    if (!text) return void res.status(400).json({ error: "send { text }" });
    try {
      const reply = await converse(req.params.potId, text);
      sendCommand(req.params.potId, { emotion: reply.emotion, ms: 4000 });
      res.json({ heard: text, reply: reply.say, emotion: reply.emotion, keepTalking: reply.keepTalking });
    } catch (err) {
      console.error("chat: failed:", err);
      res.status(500).json({ error: String(err) });
    }
  });

  // ---- plants chatting with each other ----
  app.get("/api/chatter", (_req, res) => {
    res.json(chatterState());
  });

  // body: { a, b } (two pot ids)
  app.post("/api/chatter/start", express.json(), (req, res) => {
    try {
      res.json(startChat(String(req.body?.a), String(req.body?.b)));
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post("/api/chatter/stop", (_req, res) => {
    stopChat();
    res.json(chatterState());
  });

  // body: { auto?, everyMin?, remarks? }
  app.put("/api/chatter/settings", express.json(), (req, res) => {
    saveChatterSettings(req.body ?? {});
    res.json(chatterState());
  });

  // spoken replies the pot downloads and plays
  app.use("/audio", express.static(AUDIO_DIR));

  // The pot sends a WAV of what you said; we answer with what it should say.
  // speech -> text (whisper) -> reply + emotion (Claude) -> speech (Kokoro)
  app.post(
    "/api/pots/:potId/voice",
    express.raw({ type: "audio/wav", limit: "5mb" }),
    async (req, res) => {
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: "send a WAV with Content-Type: audio/wav" });
        return;
      }
      const potId = req.params.potId;
      try {
        humanTalking(potId); // a human is talking: everyone else hush
        const t0 = Date.now();
        const heard = await transcribe(req.body);
        const t1 = Date.now();
        console.log(`voice: ${potId} heard "${heard}"`);

        const reply: PlantReply = heard
          ? await converse(potId, heard)
          : { say: "Sorry, I didn't catch that.", emotion: "confused", keepTalking: false };
        const t2 = Date.now();
        console.log(
          `voice: ${potId} says "${reply.say}" [${reply.emotion}]${reply.keepTalking ? " (listening for an answer)" : ""}`,
        );

        const pot = getPot(potId);
        const { file } = await speak(reply.say, pot ? voiceFor(pot) : undefined);
        const t3 = Date.now();
        console.log(
          `voice: whisper ${(t1 - t0) / 1000}s, claude ${(t2 - t1) / 1000}s, speech ${(t3 - t2) / 1000}s`,
        );
        // listen: the plant expects an answer, so the pot reopens its mic
        res.json({ heard, reply: reply.say, emotion: reply.emotion, listen: reply.keepTalking, audio: `/audio/${file}` });
      } catch (err) {
        console.error("voice: failed:", err);
        res.status(500).json({ error: String(err) });
      }
    },
  );

  app.listen(4000, () => console.log("api: http://localhost:4000"));
}
