import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { KokoroTTS } from "kokoro-js";

const run = promisify(execFile);

// Paths are relative to server/ (where `npm run server` runs)
const WHISPER_MODEL = "models/ggml-base.en.bin";
export const AUDIO_DIR = "audio"; // spoken replies, served at /audio/<file>
const KEEP_AUDIO_MS = 60 * 60 * 1000; // delete old replies after an hour

// Text-to-speech with Kokoro, a small local neural voice model.
// fp32 measured ~1 s per sentence on this Mac (q8 was ~3x slower).
// The model (~300 MB) downloads once from Hugging Face and is cached after.
const KOKORO_MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";
import { DEFAULT_VOICE, VOICES } from "./voices.js";
export { DEFAULT_VOICE, VOICES };

let tts: Promise<KokoroTTS> | null = null;
function getTts() {
  tts ??= KokoroTTS.from_pretrained(KOKORO_MODEL, { dtype: "fp32", device: "cpu" });
  tts.catch(() => (tts = null)); // let a failed load retry next time
  return tts;
}

// Load the voice model at startup so the first reply isn't slow.
export function warmUpVoice() {
  const t = Date.now();
  getTts().then(
    () => console.log(`voice: Kokoro ready (${((Date.now() - t) / 1000).toFixed(1)} s)`),
    (err) => console.error("voice: Kokoro failed to load:", err),
  );
}

// generate a unique temp path, keeps separate recordings from overwriting each other
function tmpFile(ext: string) {
  return path.join(os.tmpdir(), `pot-${crypto.randomUUID()}.${ext}`);
}

// Speech -> text with whisper.cpp. Expects a 16 kHz mono 16-bit WAV.
export async function transcribe(wav: Buffer): Promise<string> {
  const file = tmpFile("wav");
  await fs.writeFile(file, wav);
  try {
    const { stdout } = await run("whisper-cli", [
      "-m", WHISPER_MODEL, "-f", file,
      "-nt", // no timestamps
      "-np", // only print the text
    ]);
    // whisper marks non-speech like "[BLANK_AUDIO]" or "(wind blowing)"
    return stdout.replace(/\[[^\]]*\]|\([^)]*\)/g, "").trim();
    // delete the temp file 
  } finally {
    await fs.rm(file, { force: true });
  }
}

// Shapes the voice for a small speaker on a USB-powered amp:
// - highpass: a tiny speaker can't play deep bass; trying makes it rattle and click
// - lowpass: the pot plays at 16 kHz, so nothing above 7.5 kHz survives anyway
// - compressor + limiter: evens out loud syllables, so peaks don't clip or make
//   the amp's 5 V dip (both sound choppy), while quiet words stay clear
// - short fade in and 80 ms of silence on each end: no pop when it starts/stops
const SPEAKER_FILTER = [
  "highpass=f=180:poles=2",
  "lowpass=f=7500",
  "acompressor=threshold=-22dB:ratio=3:attack=5:release=120:makeup=2",
  "alimiter=limit=0.7:level=false",
  "afade=t=in:d=0.01",
  "adelay=80:all=1",
  "apad=pad_dur=0.08",
].join(",");

// Text -> speech with Kokoro, converted to MP3 for the ESP32.
// Returns the file name inside AUDIO_DIR and how long it plays for.
// 1. creates the audio directory if needed and removes old replies, 2. uses kokoro
// to generate speech or default if voice isn't supported 3. calculates generated 
// audio's duration 4. saves the temp wav 5. runs ffmpeg to apply filters and convert to mp3
// 5. deletes temp wav and returns file and time 
export async function speak(
  text: string,
  voice = DEFAULT_VOICE,
): Promise<{ file: string; seconds: number }> {
  await fs.mkdir(AUDIO_DIR, { recursive: true });
  await deleteOldReplies();

  const audio = await (await getTts()).generate(text, {
    voice: (VOICES.includes(voice) ? voice : DEFAULT_VOICE) as typeof DEFAULT_VOICE,
  });
  const seconds = audio.audio.length / audio.sampling_rate;
  const wav = tmpFile("wav");
  const mp3 = `${crypto.randomUUID()}.mp3`;
  await fs.writeFile(wav, Buffer.from(audio.toWav()));
  try {
    await run("ffmpeg", [
      "-loglevel", "error", "-y", "-i", wav,
      "-af", SPEAKER_FILTER,
      "-ac", "1", "-ar", "22050", "-b:a", "64k", // mono, small: it's a tiny speaker
      path.join(AUDIO_DIR, mp3),
    ]);
  } finally {
    await fs.rm(wav, { force: true });
  }
  return { file: mp3, seconds };
}

// checks files in the audio directory and deletes those last modified more than an hour ago 
async function deleteOldReplies() {
  const now = Date.now();
  for (const name of await fs.readdir(AUDIO_DIR)) {
    const file = path.join(AUDIO_DIR, name);
    const { mtimeMs } = await fs.stat(file);
    if (now - mtimeMs > KEEP_AUDIO_MS) await fs.rm(file, { force: true });
  }
}
