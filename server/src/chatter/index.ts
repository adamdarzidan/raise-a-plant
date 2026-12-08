// Plants chatting with each other, and "who's allowed to talk right now".
//
// Only one voice at a time:
// - A plant chat plays one line at a time: the next line only starts once the
//   pot reports it finished the last one.
// - When a human starts talking to any pot (button press, the mic reopening
//   for a follow-up, or a voice/typed message), any plant chat stops at once
//   and every other pot goes quiet and looks over ("stop and listen").
// - Plants don't start a chat while a human conversation is going on.

import crypto from "node:crypto";
import { plantChatLine, type PlantReply } from "../ai/index.js";
import { remember } from "../db/memory.js";
import { getPot, isOnline, listPots, potName, voiceFor } from "../db/pots.js";
import { getLatestReading, getStats } from "../db/readings.js";
import { getSetting, setSetting } from "../db/settings.js";
import { potEvents, type PotEvent } from "../events.js";
import { sendCommand } from "../mqtt/index.js";
import { speak } from "../voice/index.js";

const MAX_LINES = 8; // a chat never runs longer than this
const HUMAN_QUIET_MS = 2 * 60_000; // no auto chats this soon after a human talked
const MANUAL_QUIET_MS = 15_000; // "start chat" button: wait this long after a human
const AUTO_CHECK_MS = 30_000;

export type ChatLine = { potId: string; name: string; say: string; emotion: string; ts: number };
export type Chat = {
  id: string;
  pots: [string, string];
  lines: ChatLine[];
  status: "running" | "finished" | "interrupted" | "failed";
  reason?: string | undefined;
  startedBy: "dashboard" | "auto";
  startedAt: number;
  endedAt?: number;
};

let current: Chat | null = null; // the running chat, or the last one
let ctrl: AbortController | null = null;
let lastHuman = 0;
let lastChatEnd = Date.now(); // so the first auto chat waits a full interval
let floorHeldUntil = 0; // a plant is making a remark (see sayOnPot)

export const chatterSettings = () => ({
  auto: getSetting("chatter_auto", false),
  everyMin: getSetting("chatter_every_min", 15),
  remarks: getSetting("remarks", true), // plants comment on big sensor changes
});

export function saveChatterSettings(s: { auto?: boolean; everyMin?: number; remarks?: boolean }) {
  if (s.remarks !== undefined) setSetting("remarks", !!s.remarks);
  if (s.auto !== undefined) setSetting("chatter_auto", !!s.auto);
  if (s.everyMin !== undefined) setSetting("chatter_every_min", Math.max(1, Math.round(s.everyMin)));
}

export function chatterState() {
  return {
    chat: current,
    ...chatterSettings(),
    humanTalking: Date.now() - lastHuman < MANUAL_QUIET_MS,
  };
}

// ---- floor control ----

// Nobody is talking: no plant chat, no remark playing, and no human for quietMs.
export function floorIsFree(quietMs = HUMAN_QUIET_MS) {
  return current?.status !== "running" && Date.now() > floorHeldUntil && Date.now() - lastHuman > quietMs;
}

// One plant says something on its own (e.g. reacting to its sensors).
// listen: reopen its mic afterwards, for when it asked you something.
export async function sayOnPot(potId: string, reply: PlantReply, listen: boolean) {
  const pot = getPot(potId);
  if (!pot || !isOnline(pot)) return "offline";
  const { file, seconds } = await speak(reply.say, voiceFor(pot));
  floorHeldUntil = Date.now() + (seconds + 15) * 1000;
  try {
    return await playLine(potId, file, seconds, reply.emotion, new AbortController().signal, listen);
  } finally {
    floorHeldUntil = 0;
  }
}

// A human is talking to potId: everyone else stops and listens.
export function humanTalking(potId: string) {
  lastHuman = Date.now();
  if (current?.status === "running") {
    const who = getPot(potId);
    stopChat(`a human started talking to ${who ? potName(who) : potId}`);
  }
  for (const p of listPots()) {
    if (p.id !== potId && isOnline(p)) sendCommand(p.id, { stop: true, emotion: "curious", ms: 4000 });
  }
}

export function stopChat(reason = "stopped from the dashboard") {
  if (!current || current.status !== "running") return;
  ctrl?.abort();
  end(current, "interrupted", reason);
  for (const id of current.pots) sendCommand(id, { stop: true });
}

function end(chat: Chat, status: Chat["status"], reason?: string) {
  if (chat.status !== "running") return;
  chat.status = status;
  chat.reason = reason;
  chat.endedAt = lastChatEnd = Date.now();
  console.log(`chatter: chat ${status}${reason ? ` (${reason})` : ""}`);
}

// ---- running a chat ----

export function startChat(a: string, b: string, startedBy: Chat["startedBy"] = "dashboard") {
  if (a === b) throw new Error("pick two different pots");
  if (!getPot(a) || !getPot(b)) throw new Error("unknown pot");
  if (current?.status === "running") throw new Error("a chat is already going");
  if (Date.now() - lastHuman < MANUAL_QUIET_MS) throw new Error("someone is talking to a plant right now");
  if (Date.now() < floorHeldUntil) throw new Error("a plant is talking right now");

  const chat: Chat = { id: crypto.randomUUID(), pots: [a, b], lines: [], status: "running", startedBy, startedAt: Date.now() };
  current = chat;
  ctrl = new AbortController();
  console.log(`chatter: ${a} and ${b} start chatting (${startedBy})`);
  run(chat, ctrl.signal).catch((err) => {
    console.error("chatter: failed:", err);
    end(chat, "failed", String(err));
  });
  return chat;
}

type Prepared = { line: ChatLine; reply: PlantReply; file: string | null; seconds: number };

// Writes line i (Claude + voice). Called while the previous line is still
// playing, so the plants answer each other without long pauses.
async function prepare(chat: Chat, i: number): Promise<Prepared> {
  const speakerId = chat.pots[i % 2]!;
  const otherId = chat.pots[(i + 1) % 2]!;
  const pot = getPot(speakerId)!;
  const other = getPot(otherId)!;
  const lines = chat.lines.map((l) => ({ fromMe: l.potId === speakerId, text: l.say }));

  const reply = await plantChatLine(
    { name: pot.name, potId: pot.id, reading: getLatestReading(pot.id), stats: getStats(pot.id) },
    { preset: pot.preset, custom: pot.custom_personality },
    { name: potName(other) },
    lines,
    i === MAX_LINES - 1,
  );

  // offline pots still "talk" (shown on the dashboard), just without audio
  let file: string | null = null;
  let seconds = reply.say.split(/\s+/).length * 0.4;
  if (isOnline(pot)) ({ file, seconds } = await speak(reply.say, voiceFor(pot)));

  return {
    line: { potId: pot.id, name: potName(pot), say: reply.say, emotion: reply.emotion, ts: Date.now() },
    reply,
    file,
    seconds,
  };
}

async function run(chat: Chat, signal: AbortSignal) {
  let next = prepare(chat, 0);
  for (let i = 0; i < MAX_LINES; i++) {
    const p = await next;
    if (signal.aborted) return;

    const prev = chat.lines[chat.lines.length - 1];
    chat.lines.push(p.line);
    console.log(`chatter: ${p.line.name}: "${p.line.say}" [${p.line.emotion}]`);
    const otherId = chat.pots[(i + 1) % 2]!;
    remember(
      p.line.potId,
      prev ? prev.say : `(you started chatting with ${getPot(otherId) ? potName(getPot(otherId)!) : otherId})`,
      p.line.say,
      p.line.emotion,
      otherId,
    );

    // the first line always gets an answer; after that the speaker decides
    const last = i === MAX_LINES - 1 || (i >= 1 && !p.reply.keepTalking);
    if (!last) {
      next = prepare(chat, i + 1);
      next.catch(() => {}); // if we stop early, nobody awaits it
    }

    const result = await playLine(p.line.potId, p.file, p.seconds, p.line.emotion, signal);
    if (signal.aborted) return;
    if (result === "busy" || result === "interrupted") {
      end(chat, "interrupted", `${p.line.name} was busy with a human`);
      return;
    }
    if (last) break;
  }
  end(chat, "finished");
}

// Plays a line on a pot and waits until the pot says it's done.
function playLine(
  potId: string,
  file: string | null,
  seconds: number,
  emotion: string,
  signal: AbortSignal,
  listen = false,
): Promise<string> {
  const id = crypto.randomUUID().slice(0, 8);
  if (file) sendCommand(potId, { play: `/audio/${file}`, emotion, id, ...(listen ? { listen: true } : {}) });

  return new Promise((resolve) => {
    const finish = (result: string) => {
      clearTimeout(timer);
      potEvents.off("event", onEvent);
      signal.removeEventListener("abort", onAbort);
      resolve(result);
    };
    const onEvent = (e: PotEvent) => {
      if (e.potId === potId && e.id === id && ["done", "busy", "interrupted"].includes(e.type)) finish(e.type);
    };
    const onAbort = () => finish("aborted");
    // no audio: just give it the time it would take to say it.
    // audio: the pot should answer; if it never does, carry on anyway.
    const timer = setTimeout(() => finish(file ? "timeout" : "done"), (file ? seconds + 15 : seconds) * 1000);
    potEvents.on("event", onEvent);
    signal.addEventListener("abort", onAbort);
  });
}

// ---- setup ----

export function initChatter() {
  potEvents.on("event", (e: PotEvent) => {
    if (e.type === "listening") humanTalking(e.potId);
  });

  // plants chatting on their own (turned on from the dashboard)
  setInterval(() => {
    const { auto, everyMin } = chatterSettings();
    if (!auto || !floorIsFree()) return;
    if (Date.now() - lastChatEnd < everyMin * 60_000) return;
    const online = listPots().filter(isOnline);
    if (online.length < 2) return;
    const [a, b] = online.sort(() => Math.random() - 0.5);
    try {
      startChat(a!.id, b!.id, "auto");
    } catch (err) {
      console.error("chatter: couldn't start:", err);
    }
  }, AUTO_CHECK_MS);
}
