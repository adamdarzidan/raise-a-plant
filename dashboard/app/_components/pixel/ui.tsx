"use client";

// Building blocks for the pixel UI. Styles live in app/globals.css (px-*).

import { useEffect, useState } from "react";

// A game window: notched border with a title tab on top.
export function Panel({
  title,
  accent = "var(--color-gold)",
  children,
  className = "",
  fill,
}: {
  title?: string;
  accent?: string;
  children: React.ReactNode;
  className?: string;
  fill?: string;
}) {
  return (
    <section
      className={`px-box px-drop ${title ? "pt-6" : "pt-4"} px-4 pb-4 ${className}`}
      style={fill ? ({ "--fill": fill } as React.CSSProperties) : undefined}
    >
      {title && (
        <h2 className="px-box px-title" style={{ "--fill": accent, "--edge": "var(--color-ink)" } as React.CSSProperties}>
          {title}
        </h2>
      )}
      {children}
    </section>
  );
}

export function PixelButton({
  color = "var(--color-leaf)",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { color?: string }) {
  return (
    <button
      {...props}
      className={`px-box px-btn ${className}`}
      style={{ ...props.style, "--fill": color } as React.CSSProperties}
    />
  );
}

// Segmented bar, like an HP/XP meter. value 0-1.
export function Meter({
  value,
  segments = 16,
  color = "var(--color-lime)",
  empty = "var(--color-void)",
  height = 12,
}: {
  value: number;
  segments?: number;
  color?: string;
  empty?: string;
  height?: number;
}) {
  const lit = Math.round(Math.max(0, Math.min(1, value)) * segments);
  return (
    <div className="flex gap-[2px] bg-ink p-[3px]" role="meter" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
      {Array.from({ length: segments }, (_, i) => (
        <div
          key={i}
          className="flex-1"
          style={{
            height,
            background: i < lit ? color : empty,
            boxShadow: i < lit ? "inset 0 -3px 0 rgb(0 0 0 / .25), inset 0 2px 0 rgb(255 255 255 / .25)" : undefined,
          }}
        />
      ))}
    </div>
  );
}

// Blinking status light
export function Lamp({ on, size = 8 }: { on: boolean; size?: number }) {
  return (
    <span
      className={`inline-block ${on ? "anim-blink" : ""}`}
      style={{
        width: size,
        height: size,
        background: on ? "var(--color-lime)" : "var(--color-slate)",
        boxShadow: on ? "0 0 0 2px var(--color-leaf)" : "0 0 0 2px var(--color-shade)",
        animationDuration: "1.6s",
      }}
      title={on ? "online" : "offline"}
    />
  );
}

// Text that types itself out, RPG style. Give it key={text} to restart.
export function Typewriter({ text, speed = 24, onDone }: { text: string; speed?: number; onDone?: () => void }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (n >= text.length) {
      onDone?.();
      return;
    }
    const t = setTimeout(() => setN(n + 1), speed);
    return () => clearTimeout(t);
  }, [n, text, speed, onDone]);
  return (
    <span>
      {text.slice(0, n)}
      <span className="invisible">{text.slice(n)}</span>
      {n >= text.length && <span className="anim-blink ml-1 text-gold">▼</span>}
    </span>
  );
}

// Re-renders every `ms` so time-based things (online lights, moods) stay
// fresh. 0 until the page has loaded (the clock can't be read while Next
// pre-renders the page), so callers treat 0 as "unknown".
export function useNow(ms = 1000) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, ms);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [ms]);
  return now;
}

// Big number readout with a small unit
export function Readout({ value, unit, color = "var(--color-snow)" }: { value: string; unit?: string; color?: string }) {
  return (
    <div className="font-readout leading-none" style={{ color }}>
      <span className="text-5xl">{value}</span>
      {unit && <span className="ml-1 text-2xl text-mist">{unit}</span>}
    </div>
  );
}
