"use client";

// Personalize the page: pick a theme, recolour anything, switch effects.
// (There's also a secret in here.)
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import PotPortrait from "../_components/pixel/PotPortrait";
import { Lamp, Meter, Panel, PixelButton } from "../_components/pixel/ui";
import { COLOR_GROUPS, resetTheme, saveTheme, THEME_PRESETS, type Theme } from "../_lib/theme";
import { useTheme } from "../_lib/useTheme";

const SAMPLE = ["ink", "shade", "mist", "snow", "gold", "lime", "ruby", "sky"];

export default function Personalize() {
  const theme = useTheme();
  const update = (change: Partial<Theme>) => saveTheme({ ...theme, ...change });
  const setColor = (key: string, value: string) => update({ colors: { ...theme.colors, [key]: value } });
  const activePreset = THEME_PRESETS.find((p) =>
    Object.entries(p.colors).every(([k, v]) => theme.colors[k]?.toLowerCase() === v.toLowerCase()),
  )?.id;

  return (
    <main className="mx-auto w-full max-w-6xl space-y-8 p-4 sm:p-8">
      <header className="flex items-center justify-between">
        <h1 className="font-pixel text-lg text-lime sm:text-2xl" style={{ textShadow: "3px 3px 0 var(--color-teal)" }}>
          PERSONALIZE
        </h1>
        <Link href="/" className="font-pixel text-[9px] text-gold hover:text-snow">
          ◀ DASHBOARD
        </Link>
      </header>

      {/* themes */}
      <Panel title="Themes" accent="var(--color-gold)">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {THEME_PRESETS.map((p) => {
            const on = p.id === activePreset;
            return (
              <button
                key={p.id}
                onClick={() => update({ colors: p.colors })}
                aria-pressed={on}
                className={`px-box flex flex-col gap-2 p-2 ${on ? "anim-bob" : "hover:brightness-125"}`}
                style={{ "--fill": p.colors.ink, "--edge": on ? "var(--color-gold)" : p.colors.mist } as React.CSSProperties}
              >
                <div className="grid grid-cols-4 gap-[2px]">
                  {SAMPLE.map((k) => (
                    <div key={k} className="h-4" style={{ background: p.colors[k] }} />
                  ))}
                </div>
                <span className="font-pixel text-[8px]" style={{ color: p.colors.snow }}>
                  {p.name}
                </span>
              </button>
            );
          })}
        </div>
      </Panel>

      <div className="grid items-start gap-x-6 gap-y-8 lg:grid-cols-[1fr_340px]">
        {/* colour editor */}
        <Panel title="Colors" accent="var(--color-sky)" className="space-y-6">
          {COLOR_GROUPS.map((g) => (
            <div key={g.title} className="space-y-3">
              <span className="px-label">{g.title}</span>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {g.colors.map((c) => (
                  <label
                    key={c.key}
                    className="px-box flex cursor-pointer items-center gap-3 p-2 hover:brightness-125"
                    style={{ "--fill": "var(--color-void)", "--edge": "var(--color-shade)" } as React.CSSProperties}
                  >
                    {/* the swatch is the colour picker */}
                    <span className="relative h-8 w-8 shrink-0" style={{ background: theme.colors[c.key], boxShadow: "0 0 0 3px var(--color-ink)" }}>
                      <input
                        type="color"
                        value={theme.colors[c.key]}
                        onChange={(e) => setColor(c.key, e.target.value)}
                        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                        aria-label={c.label}
                      />
                    </span>
                    <span className="min-w-0">
                      <span className="block font-pixel text-[8px] text-snow">{c.label}</span>
                      <span className="block font-readout text-lg text-slate">{theme.colors[c.key]?.toUpperCase()}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </Panel>

        <div className="space-y-8">
          {/* live preview */}
          <Panel title="Preview" accent="var(--color-lime)" className="space-y-4">
            <div className="flex items-end justify-center gap-6">
              <PotPortrait mood="happy" scale={4} />
              <PotPortrait mood="angry" scale={4} />
            </div>
            <Meter value={0.7} color="var(--color-gold)" segments={16} height={8} />
            <div className="flex items-center gap-3 font-readout text-xl text-mist">
              <Lamp on /> online <span className="text-slate">· dim text</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <PixelButton>Go</PixelButton>
              <PixelButton color="var(--color-ruby)">Stop</PixelButton>
            </div>
          </Panel>

          {/* effects */}
          <Panel title="Effects" accent="var(--color-ice)" className="space-y-3">
            {(
              [
                ["scanlines", "CRT scanlines"],
                ["pattern", "Checkerboard backdrop"],
                ["motion", "Animations"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => update({ [key]: !theme[key] })}
                className="flex w-full items-center justify-between font-readout text-2xl text-snow"
                role="switch"
                aria-checked={theme[key]}
              >
                {label}
                <span
                  className="px-box px-2 py-1 font-pixel text-[8px]"
                  style={
                    {
                      "--fill": theme[key] ? "var(--color-leaf)" : "var(--color-void)",
                      "--edge": "var(--color-ink)",
                      color: theme[key] ? "var(--color-snow)" : "var(--color-slate)",
                    } as React.CSSProperties
                  }
                >
                  {theme[key] ? "ON" : "OFF"}
                </span>
              </button>
            ))}
          </Panel>

          <PixelButton color="var(--color-slate)" onClick={resetTheme} className="w-[calc(100%-8px)]">
            Reset to default
          </PixelButton>
        </div>
      </div>

      <SecretBlock />
    </main>
  );
}

// A "?" block tucked in the corner. Hit it to find the UI kit.
function SecretBlock() {
  const router = useRouter();
  const [hit, setHit] = useState(false);
  return (
    <div className="flex justify-end pt-8">
      <button
        aria-label="secret"
        title="?"
        onClick={() => {
          setHit(true);
          setTimeout(() => router.push("/kit"), 450);
        }}
        className={`px-box flex h-9 w-9 items-center justify-center font-pixel text-xs opacity-40 transition-none hover:opacity-100 ${hit ? "anim-pop" : "px-secret"}`}
        style={{ "--fill": hit ? "var(--color-gold)" : "var(--color-ember)", "--edge": "var(--color-ink)", color: "var(--color-ink)" } as React.CSSProperties}
      >
        {hit ? "★" : "?"}
      </button>
    </div>
  );
}
