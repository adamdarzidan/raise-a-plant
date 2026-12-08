"use client";

// Plants chatting with each other, shown as a game cutscene: two plants face
// each other and their lines type out in a dialog box. Only one talks at a
// time, and a human talking to any pot interrupts.
import { useEffect, useState } from "react";
import { api, potLabel, type Chatter, type Pot } from "../_lib/api";
import { potMood } from "../_lib/mood";
import PotPortrait from "./pixel/PotPortrait";
import { Panel, PixelButton, Typewriter, useNow } from "./pixel/ui";

export default function PlantChat({ pots }: { pots: Pot[] }) {
  const [state, setState] = useState<Chatter | null>(null);
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [error, setError] = useState("");
  const now = useNow(1000);

  useEffect(() => {
    let cancelled = false;
    const load = () => api.chatter().then((s) => !cancelled && setState(s), () => {});
    load();
    const id = setInterval(load, 1500);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  const remarksToggle = (
    <label className="flex flex-wrap items-center gap-2 font-readout text-xl text-mist">
      <input
        type="checkbox"
        className="h-4 w-4 accent-[var(--color-leaf)]"
        checked={state?.remarks ?? true}
        onChange={async (e) => setState(await api.chatterSettings({ remarks: e.target.checked }))}
      />
      Plants speak up on their own when a sensor changes a lot (watered, lights on/off…)
    </label>
  );

  if (pots.length < 2) {
    return (
      <Panel title="Plant chat" accent="var(--color-snow)" className="space-y-3">
        <p className="font-readout text-xl text-mist">Connect a second pot and the plants can talk to each other.</p>
        {remarksToggle}
      </Panel>
    );
  }

  // default picks: the first two online pots (or any two)
  const ranked = [...pots].sort((x, y) => Number(y.online) - Number(x.online));
  const potA = a || ranked[0]!.id;
  const potB = b || ranked.find((p) => p.id !== potA)!.id;
  const chat = state?.chat;
  const running = chat?.status === "running";
  const left = pots.find((p) => p.id === (chat && running ? chat.pots[0] : potA));
  const right = pots.find((p) => p.id === (chat && running ? chat.pots[1] : potB));
  const lines = chat?.lines ?? [];
  const last = lines[lines.length - 1];
  const speaking = running ? last?.potId : undefined;

  async function start() {
    setError("");
    try {
      await api.startChatter(potA, potB);
      setState(await api.chatter());
    } catch (e) {
      setError(String(e).replace(/^Error: \d+: /, "").replace(/[{}"]|error:/g, ""));
    }
  }

  const select = (value: string, onChange: (v: string) => void) => (
    <select
      className="px-box px-input !w-auto !text-lg"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={running}
    >
      {pots.map((p) => (
        <option key={p.id} value={p.id}>
          {potLabel(p)}
          {p.online ? "" : " (offline)"}
        </option>
      ))}
    </select>
  );

  const portrait = (pot: Pot | undefined, flip: boolean) =>
    pot && (
      <div className="flex flex-col items-center gap-1" style={{ opacity: speaking && speaking !== pot.id ? 0.55 : 1 }}>
        <div style={{ transform: flip ? "scaleX(-1)" : undefined }}>
          <PotPortrait
            mood={speaking === pot.id && last ? last.emotion : potMood(pot, now)}
            scale={4}
            talking={speaking === pot.id}
          />
        </div>
        <span className="font-pixel text-[8px] text-gold">{potLabel(pot).toUpperCase()}</span>
      </div>
    );

  return (
    <Panel title="Plant chat" accent="var(--color-snow)" className="space-y-4">
      {/* stage */}
      <div
        className="relative flex items-end justify-around overflow-hidden px-4 pt-4 pb-2"
        style={{ background: "linear-gradient(to bottom, var(--color-navy) 0 70%, var(--color-teal) 70%)" }}
      >
        {portrait(left, false)}
        <span className="mb-16 font-pixel text-sm text-gold">{running ? <span className="anim-blink">VS</span> : "&"}</span>
        {portrait(right, true)}
      </div>

      {/* dialog box */}
      <div
        className="px-box min-h-28 space-y-1 p-3"
        style={{ "--fill": "var(--color-void)", "--edge": "var(--color-snow)" } as React.CSSProperties}
      >
        {lines.length === 0 ? (
          <p className="font-readout text-xl text-slate">
            {running ? <span className="anim-blink">Thinking of something to say…</span> : "Pick two plants and press START."}
          </p>
        ) : (
          lines.slice(-4).map((l, i, shown) => (
            <p key={l.ts} className={`font-readout text-xl leading-snug ${i === shown.length - 1 ? "text-snow" : "text-slate"}`}>
              <span className="mr-2 font-pixel text-[8px] text-gold">{l.name.toUpperCase()}</span>
              {i === shown.length - 1 && running ? <Typewriter key={l.ts} text={l.say} speed={30} /> : l.say}
            </p>
          ))
        )}
        {chat && !running && (
          <p className="font-pixel text-[8px] text-mist">
            — {chat.status.toUpperCase()}
            {chat.reason ? `: ${chat.reason}` : ""} —
          </p>
        )}
      </div>

      {/* controls */}
      <div className="flex flex-wrap items-center gap-3">
        {select(potA, setA)}
        <span className="font-pixel text-[9px] text-mist">&</span>
        {select(potB, setB)}
        {running ? (
          <PixelButton color="var(--color-ruby)" onClick={async () => setState(await api.stopChatter())}>
            Stop
          </PixelButton>
        ) : (
          <PixelButton disabled={potA === potB || state?.humanTalking} onClick={start}>
            Start
          </PixelButton>
        )}
        {state?.humanTalking && <span className="font-readout text-lg text-mist">(a human is talking)</span>}
      </div>

      <label className="flex flex-wrap items-center gap-2 font-readout text-xl text-mist">
        <input
          type="checkbox"
          className="h-4 w-4 accent-[var(--color-leaf)]"
          checked={state?.auto ?? false}
          onChange={async (e) => setState(await api.chatterSettings({ auto: e.target.checked }))}
        />
        Let online plants chat on their own every
        <input
          type="number"
          min={1}
          className="px-box px-input !w-20 !py-0 !text-xl"
          value={state?.everyMin ?? 15}
          onChange={async (e) => setState(await api.chatterSettings({ everyMin: Number(e.target.value) || 1 }))}
        />
        min
      </label>

      {remarksToggle}

      {error && <p className="font-readout text-lg text-ruby">{error}</p>}
    </Panel>
  );
}
