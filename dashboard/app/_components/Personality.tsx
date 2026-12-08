"use client";

// Settings as a character-select screen: name, voice cartridge and a
// personality "class" grid. Render with key={pot.id} so the form resets
// when you switch plants.
import { useState } from "react";
import { api, type Pot, type Preset } from "../_lib/api";
import Sprite from "./pixel/Sprite";
import { PRESET_ICONS } from "./pixel/sprites";
import { Panel, PixelButton } from "./pixel/ui";

export default function Personality({
  pot,
  presets,
  voices,
  onSaved,
}: {
  pot: Pot;
  presets: Preset[];
  voices: string[];
  onSaved: () => void;
}) {
  const [name, setName] = useState(pot.name ?? "");
  const [preset, setPreset] = useState(pot.preset);
  const [custom, setCustom] = useState(pot.customPersonality ?? "");
  const [voice, setVoice] = useState(pot.voice);
  const [status, setStatus] = useState<{ text: string; ok: boolean; n: number } | null>(null);

  const changed =
    name !== (pot.name ?? "") ||
    preset !== pot.preset ||
    voice !== pot.voice ||
    (preset === "custom" && custom !== (pot.customPersonality ?? ""));
  const chosen = presets.find((p) => p.id === preset);
  const classes = [...presets, { id: "custom", label: "Custom", prompt: "" }];

  async function save() {
    if (preset === "custom" && !custom.trim()) {
      setStatus({ text: "WRITE A PERSONALITY FIRST", ok: false, n: Date.now() });
      return;
    }
    try {
      await api.saveSettings(pot.id, { name: name.trim() || null, preset, customPersonality: custom, voice });
      setStatus({ text: "SAVED!", ok: true, n: Date.now() });
      onSaved();
    } catch (e) {
      setStatus({ text: `ERROR: ${e}`, ok: false, n: Date.now() });
    }
  }

  const vi = Math.max(0, voices.indexOf(voice));
  const cycleVoice = (d: number) => setVoice(voices[(vi + d + voices.length) % voices.length]!);

  return (
    <Panel title="Character" accent="var(--color-gold)" className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="block space-y-2">
          <span className="px-label">Name</span>
          <input className="px-box px-input" placeholder={pot.id} value={name} maxLength={24} onChange={(e) => setName(e.target.value)} />
        </label>

        <div className="space-y-2">
          <span className="px-label">Voice</span>
          <div className="flex items-center gap-2">
            <button className="px-box px-btn" style={{ "--fill": "var(--color-slate)" } as React.CSSProperties} onClick={() => cycleVoice(-1)} aria-label="previous voice">
              ◀
            </button>
            {/* the "cartridge" */}
            <div
              className="px-box flex-1 py-1 text-center"
              style={{ "--fill": "var(--color-plum)", "--edge": "var(--color-ink)" } as React.CSSProperties}
            >
              <div className="font-pixel text-[10px] text-gold">{voiceName(voice)}</div>
              <div className="font-readout text-lg text-mist">{voiceKind(voice)}</div>
            </div>
            <button className="px-box px-btn" style={{ "--fill": "var(--color-slate)" } as React.CSSProperties} onClick={() => cycleVoice(1)} aria-label="next voice">
              ▶
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <span className="px-label">Choose a class</span>
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {classes.map((c) => {
            const on = c.id === preset;
            return (
              <button
                key={c.id}
                onClick={() => setPreset(c.id)}
                className={`px-box flex flex-col items-center gap-2 px-1 py-3 ${on ? "anim-bob" : "hover:brightness-125"}`}
                style={
                  {
                    "--fill": on ? "var(--color-navy)" : "var(--color-void)",
                    "--edge": on ? "var(--color-gold)" : "var(--color-shade)",
                  } as React.CSSProperties
                }
                aria-pressed={on}
              >
                <div className="flex h-10 items-center">
                  <Sprite map={PRESET_ICONS[c.id] ?? PRESET_ICONS.custom!} scale={iconScale(PRESET_ICONS[c.id])} />
                </div>
                <span className={`w-full font-pixel text-[7px] leading-tight [overflow-wrap:anywhere] ${on ? "text-gold" : "text-mist"}`}>{c.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {preset === "custom" ? (
        <label className="block space-y-2">
          <span className="px-label">Write its personality (sent to Claude as the prompt)</span>
          <textarea
            className="px-box px-input h-36 resize-y"
            placeholder="You are a laid-back surfer plant who calls everyone dude…"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
          />
          <span className="block font-readout text-lg text-slate">
            Just the character. Sensors, short replies and picking a face are added automatically.
          </span>
        </label>
      ) : (
        chosen && (
          <div className="px-box p-3" style={{ "--fill": "var(--color-void)", "--edge": "var(--color-shade)" } as React.CSSProperties}>
            <p className="font-readout text-xl leading-snug text-mist">{chosen.prompt}</p>
          </div>
        )
      )}

      <div className="flex items-center gap-4">
        <PixelButton disabled={!changed} onClick={save}>
          Save
        </PixelButton>
        {status && (
          <span key={status.n} className={`anim-pop font-pixel text-[10px] ${status.ok ? "text-lime" : "text-ruby"}`}>
            {status.text}
          </span>
        )}
      </div>
    </Panel>
  );
}

const iconScale = (map?: string[]) => {
  const size = Math.max(map?.length ?? 8, ...(map ?? [""]).map((r) => r.length));
  return size > 10 ? 3 : 4;
};

// "bm_lewis" -> "LEWIS", "BRITISH ♂"
const voiceName = (v: string) => (v.split("_")[1] ?? v).toUpperCase();
function voiceKind(v: string) {
  const tag = v.split("_")[0] ?? "";
  return `${tag[0] === "b" ? "BRITISH" : "AMERICAN"} ${tag[1] === "f" ? "♀" : "♂"}`;
}
