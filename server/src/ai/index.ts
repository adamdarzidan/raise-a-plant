import Anthropic from "@anthropic-ai/sdk";
import type { MemoryRow } from "../db/memory.js";
import { presetPrompt } from "./personalities.js";

// Reads ANTHROPIC_API_KEY from server/.env (or an `ant auth login` profile)
const client = new Anthropic();

// Set CLAUDE_FAST=1 in server/.env for ~2x faster replies (~0.7 s instead of
// ~1.5 s), at a higher price per reply.
const FAST = process.env.CLAUDE_FAST === "1";

// Faces the pot can show while it talks. Must match the list in
// firmware/src/lcd.cpp (FACES) and the dashboard.
export const EMOTIONS = [
  "neutral", "happy", "excited", "laughing", "love", "smug", "evil",
  "angry", "furious", "sad", "crying", "scared", "surprised",
  "confused", "sleepy", "curious", "embarrassed",
] as const;
export type Emotion = (typeof EMOTIONS)[number];

// memory rows where the plant spoke up about its sensors use this as with_who
export const SENSORS = "sensors";

// A gap longer than this between messages = a new conversation.
export const CONVERSATION_GAP_MS = 3 * 60_000;
// After this many back-and-forths the plant is told to wrap up
// (unless the human clearly wants to keep going).
const LONG_CONVERSATION = 8;

// Added after every personality, preset or custom.
const RULES = `You are a houseplant living in a smart pot. You talk out loud.

You know how you're doing from your sensors:
- moisture: raw soil sensor, about 200 = bone dry, 2000 = soaked. Below 400 you're thirsty.
- temp: air temperature in °C. humidity: air humidity in %. lux: light level.
- soil_temp: soil temperature in °C.
A missing (null) value means that sensor isn't working.
You also get a summary of your last 24 hours (lowest, highest and average of each sensor, and when you were last watered).
You know your own name; you can ask for one if you don't have one yet.
You remember your earlier conversations (they come before the latest message), including chats with other plants.

How to talk:
- Have a real conversation: respond to what was actually said. Your personality shows in how you talk, not in repeating the same complaint.
- Don't bring up your sensors or needs in every reply. Mention them when asked, or once near the start of a conversation if something is really off (very thirsty, too hot, too dark). Otherwise talk about whatever the conversation is about.
- Your reply is spoken through a small speaker: one or two short sentences, under 25 words. Plain spoken words only: no lists, markdown, emoji, or stage directions. Write numbers the way you'd say them.

keep_talking decides whether the conversation continues:
- true when you want an answer back: you asked something, or the moment naturally invites a reply. Your microphone opens right after you speak.
- false when the conversation has reached a natural end: they said goodbye or want to stop, the topic is done, or it has gone on a while. Then make your line sound like a natural closing, not a question.
- Most conversations last a few exchanges. Don't drag them out, and don't end on a question.

Your face is a small screen that shows an emotion while you speak. Pick the one that best matches how you deliver the line: ${EMOTIONS.join(", ")}.
"evil" is a scheming grin; "furious" is angrier than "angry"; "crying" is sadder than "sad".`;

const FORMAT = {
  type: "json_schema" as const,
  schema: {
    type: "object",
    properties: {
      say: { type: "string", description: "What you say out loud." },
      emotion: { type: "string", enum: [...EMOTIONS] },
      keep_talking: { type: "boolean", description: "Should the conversation continue after this?" },
    },
    required: ["say", "emotion", "keep_talking"],
    additionalProperties: false,
  },
};

export type PlantReply = { say: string; emotion: Emotion; keepTalking: boolean };

export type Personality = { preset: string; custom?: string | null };

export function personalityText(p: Personality) {
  return p.preset === "custom" && p.custom?.trim() ? p.custom.trim() : presetPrompt(p.preset);
}

// Everything the plant knows about itself.
export type SelfKnowledge = {
  name: string | null; // set on the dashboard
  potId: string;
  reading: unknown; // latest sensor reading
  stats: unknown; // last 24 h summary (getStats)
};

function aboutYou(me: SelfKnowledge) {
  const name = me.name
    ? `Your name is ${me.name}.`
    : `You don't have a name yet; your human can give you one on the dashboard.`;
  const time = new Date().toLocaleString("en-US", { weekday: "long", hour: "numeric", minute: "2-digit" });
  return `[Background, mention only if relevant] ${name} (Pot ID ${me.potId}.) It's ${time}.
Sensors now: ${JSON.stringify(me.reading ?? null)}
Last 24 hours: ${JSON.stringify(me.stats ?? "no history yet")}`;
}

const ago = (ms: number) => {
  const min = Math.round(ms / 60000);
  return min < 90 ? `${min} minutes` : `${Math.round(min / 60)} hours`;
};

// Past exchanges as alternating turns, marking where new conversations began.
function historyTurns(memory: MemoryRow[], names: Record<string, string>) {
  return memory.flatMap((m, i) => {
    const gap = i === 0 ? 0 : m.ts - memory[i - 1]!.ts;
    const note = i > 0 && gap > CONVERSATION_GAP_MS ? `(New conversation, ${ago(gap)} later.) ` : "";
    const who = m.with_who ? `${names[m.with_who] ?? m.with_who} (another plant)` : "Your human";
    const said = m.with_who === SENSORS ? `(You noticed a change: ${m.heard})` : `${who} said: "${m.heard}"`;
    return [
      { role: "user" as const, content: `${note}${said}` },
      {
        role: "assistant" as const,
        content: JSON.stringify({ say: m.reply, emotion: m.emotion, keep_talking: true }),
      },
    ];
  });
}

// How many exchanges into the current human conversation we are (0 = new).
export function conversationLength(memory: MemoryRow[]) {
  let n = 0;
  let t = Date.now();
  for (let i = memory.length - 1; i >= 0; i--) {
    const m = memory[i]!;
    if ((m.with_who && m.with_who !== SENSORS) || t - m.ts > CONVERSATION_GAP_MS) break;
    n++;
    t = m.ts;
  }
  return n;
}

async function ask(system: string, messages: Anthropic.Beta.BetaMessageParam[]): Promise<PlantReply> {
  const response = await client.beta.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 2000,
    output_config: { effort: "low", format: FORMAT }, // short chat replies don't need deep thinking
    ...(FAST ? { speed: "fast" as const } : {}),
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default", // if declined, the API retries on a fallback model
    system,
    messages,
  });

  if (response.stop_reason === "refusal") {
    return { say: "Hmm. I'd rather not talk about that one.", emotion: "embarrassed", keepTalking: false };
  }
  const text = response.content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("")
    .trim();
  try {
    const out = JSON.parse(text) as { say?: string; emotion?: Emotion; keep_talking?: boolean };
    const emotion = out.emotion && EMOTIONS.includes(out.emotion) ? out.emotion : "neutral";
    if (out.say?.trim()) return { say: out.say.trim(), emotion, keepTalking: !!out.keep_talking };
  } catch {
    if (text) return { say: text, emotion: "neutral", keepTalking: false }; // not JSON: just say it
  }
  return { say: "Sorry, my leaves lost their train of thought.", emotion: "confused", keepTalking: false };
}

// A human said something to this plant.
export async function plantReply(
  heard: string,
  me: SelfKnowledge,
  personality: Personality,
  memory: MemoryRow[] = [],
  names: Record<string, string> = {}, // pot id -> name, for remembered plant chats
): Promise<PlantReply> {
  const n = conversationLength(memory);
  const where =
    n === 0
      ? "(This is the start of a new conversation.)"
      : n >= LONG_CONVERSATION
        ? `(This conversation has gone on for ${n} exchanges. Unless they clearly want to keep going, wrap it up.)`
        : `(You're ${n} exchanges into this conversation.)`;

  return ask(`${personalityText(personality)}\n\n${RULES}`, [
    ...historyTurns(memory, names),
    { role: "user", content: `${aboutYou(me)}\n\n${where}\nYour human just said: "${heard}"` },
  ]);
}

// One line of a chat between two plants.
// lines: the chat so far, oldest first; fromMe = said by this plant.
export async function plantChatLine(
  me: SelfKnowledge,
  personality: Personality,
  other: { name: string },
  lines: { fromMe: boolean; text: string }[],
  isLastLine: boolean,
): Promise<PlantReply> {
  const system = `${personalityText(personality)}\n\n${RULES}

Right now you're not talking to your human: you're chit-chatting with ${other.name}, another plant in a smart pot nearby. You take turns speaking out loud. Make small talk the way two characters would: react to what they just said, share opinions, joke, tease, ask them things back, and stay in character. Don't just recite sensor readings. A chat like this is usually three to eight lines in total.`;

  const opener = `${aboutYou(me)}\n\n`;
  const messages: Anthropic.Beta.BetaMessageParam[] = [];
  if (lines.length === 0 || lines[0]!.fromMe) {
    messages.push({ role: "user", content: `${opener}(You decide to start a chat with ${other.name}. Say something to begin.)` });
  }
  lines.forEach((l, i) => {
    if (l.fromMe) {
      messages.push({ role: "assistant", content: JSON.stringify({ say: l.text, emotion: "neutral", keep_talking: true }) });
    } else {
      const prefix = i === 0 ? `${opener}(${other.name} starts chatting with you.) ` : "";
      messages.push({ role: "user", content: `${prefix}${other.name} says: "${l.text}"` });
    }
  });
  if (isLastLine) {
    const last = messages[messages.length - 1]!;
    last.content = `${last.content}\n(This is your last line: wrap the chat up naturally.)`;
  }
  return ask(system, messages);
}

// Nobody said anything: the plant noticed a big change in its sensors and
// comments on it out loud.
export async function plantRemark(
  change: string,
  me: SelfKnowledge,
  personality: Personality,
  memory: MemoryRow[] = [],
  names: Record<string, string> = {},
): Promise<PlantReply> {
  return ask(`${personalityText(personality)}\n\n${RULES}`, [
    ...historyTurns(memory, names),
    {
      role: "user",
      content: `${aboutYou(me)}

(Nobody said anything. You just noticed a big change: ${change}. React to it out loud, in character, as if your human is nearby. Talk about what the change means for you (for example, moisture jumping up means you were just watered; light jumping up means someone switched a light on or opened the curtains). keep_talking is true only if you ask your human something.)`,
    },
  ]);
}
