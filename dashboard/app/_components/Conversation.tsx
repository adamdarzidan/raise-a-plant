"use client";

// The plant's memory as a quest log of dialog boxes, plus a box to type
// to it (handy for trying a personality without the hardware).
import { useCallback, useEffect, useRef, useState } from "react";
import { api, type Memory, type Pot } from "../_lib/api";
import { faceFor } from "./pixel/faces";
import Sprite from "./pixel/Sprite";
import { Meter, Panel, PixelButton, Typewriter } from "./pixel/ui";

export default function Conversation({
  pot,
  limitBytes,
  names,
}: {
  pot: Pot;
  limitBytes: number;
  names: Record<string, string>; // pot id -> name, for chats with other plants
}) {
  const [memory, setMemory] = useState<Memory[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fresh, setFresh] = useState<number | null>(null); // id of a reply to type out
  const logRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const m = await api.memory(pot.id);
      setMemory(m);
      return m;
    } catch {
      return null; // server down; the page shows that already
    }
  }, [pot.id]);

  // refresh when the pot's memory changes (e.g. after you talk to it)
  useEffect(() => {
    let cancelled = false;
    api.memory(pot.id).then((m) => !cancelled && setMemory(m), () => {});
    return () => {
      cancelled = true;
    };
  }, [pot.id, pot.memoryBytes]);

  // keep the newest entry in view
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [memory.length]);

  async function send() {
    if (!text.trim()) return;
    setBusy(true);
    setError("");
    try {
      await api.chat(pot.id, text.trim());
      setText("");
      const m = await load();
      if (m?.length) setFresh(m[m.length - 1]!.id);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function clear() {
    if (!confirm(`Erase everything ${pot.name || pot.id} remembers?`)) return;
    await api.clearMemory(pot.id);
    await load();
  }

  const plantName = (pot.name?.trim() || pot.id).toUpperCase();

  return (
    <Panel title="Quest log" accent="var(--color-ember)" className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <span className="px-label shrink-0">Memory</span>
        <div className="flex-1">
          <Meter value={pot.memoryBytes / limitBytes} color="var(--color-gold)" segments={24} height={8} />
        </div>
        <button className="font-pixel text-[8px] text-ruby hover:text-ember disabled:opacity-30" disabled={!memory.length} onClick={clear}>
          FORGET ALL
        </button>
      </div>

      <div ref={logRef} className="max-h-96 space-y-3 overflow-y-auto pr-1">
        {memory.length === 0 && <p className="font-readout text-xl text-slate">No entries yet. Say hi!</p>}
        {memory.map((m) => (
          <div key={m.id} className="space-y-2">
            <div className="text-right">
              <span className="px-label">
                {m.with_who === "sensors" ? "★ Noticed" : m.with_who ? `${names[m.with_who] ?? m.with_who} (plant)` : "You"}
              </span>
              <p className="font-readout text-xl text-mist">{m.heard}</p>
            </div>
            <div className="px-box flex gap-3 p-2" style={{ "--fill": "var(--color-void)", "--edge": "var(--color-snow)" } as React.CSSProperties}>
              <div className="shrink-0 bg-ink p-1" title={m.emotion}>
                <Sprite map={faceFor(m.emotion)} scale={2} />
              </div>
              <div>
                <span className="font-pixel text-[8px] text-gold">
                  {plantName} <span className="text-slate">· {m.emotion}</span>
                </span>
                <p className="font-readout text-xl leading-snug text-snow">
                  {m.id === fresh ? <Typewriter key={m.id} text={m.reply} /> : m.reply}
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>

      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <input
          className="px-box px-input"
          placeholder={busy ? "…" : "> type to your plant"}
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={busy}
        />
        <PixelButton disabled={busy || !text.trim()} color="var(--color-ember)">
          {busy ? <span className="anim-blink">···</span> : "Say"}
        </PixelButton>
      </form>
      {error && <p className="font-readout text-lg text-ruby">{error}</p>}
    </Panel>
  );
}
