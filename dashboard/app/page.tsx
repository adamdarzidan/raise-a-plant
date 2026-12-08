"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import Analytics from "./_components/analytics/Analytics";
import Conversation from "./_components/Conversation";
import Personality from "./_components/Personality";
import PlantCard from "./_components/PlantCard";
import PlantChat from "./_components/PlantChat";
import Readings from "./_components/Readings";
import PotPortrait from "./_components/pixel/PotPortrait";
import { Lamp, Panel, useNow } from "./_components/pixel/ui";
import { api, potLabel, type PotsResponse } from "./_lib/api";
import { potMood } from "./_lib/mood";

// One "party member" per pot the server has heard from (over MQTT, or the
// USB cable bridge). New pots show up on their own.
export default function Home() {
  const [data, setData] = useState<PotsResponse | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const view = useView();
  const now = useNow(1000);

  const refresh = useCallback(async () => {
    try {
      setData(await api.pots());
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api.pots().then(
        (d) => {
          if (cancelled) return;
          setData(d);
          setError(null);
        },
        (e) => !cancelled && setError(String(e)),
      );
    load();
    const id = setInterval(load, 3000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  const pots = data?.pots ?? [];
  // the selected plant, or the first online one, or the first one
  const pot = pots.find((p) => p.id === selected) ?? pots.find((p) => p.online) ?? pots[0];
  const presetLabel = (id: string) => data?.presets.find((p) => p.id === id)?.label ?? "Custom";

  async function forget() {
    if (!pot || !confirm(`Remove ${potLabel(pot)} and all its data? (It comes back if it connects again.)`)) return;
    await api.forget(pot.id);
    setSelected(null);
    refresh();
  }

  return (
    <main className="mx-auto w-full max-w-6xl space-y-8 p-4 sm:p-8">
      {/* title bar */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-pixel text-lg text-lime sm:text-2xl" style={{ textShadow: "3px 3px 0 var(--color-teal)" }}>
          DIGITAL&nbsp;POT
        </h1>
        <div className="flex items-center gap-4 font-pixel text-[9px]">
          <span className="flex items-center gap-2 text-mist">
            <Lamp on={!error && !!data} /> {error ? "NO SERVER" : `${pots.filter((p) => p.online).length} ONLINE`}
          </span>
          <Link href="/personalize" className="text-gold hover:text-snow">
            PERSONALIZE ▶
          </Link>
        </div>
      </header>

      {error && (
        <Panel title="Game over?" accent="var(--color-ruby)">
          <p className="font-readout text-2xl text-snow">
            Can&apos;t reach the server on port 4000. <span className="anim-blink text-gold">PRESS START</span>{" "}
            (<code>npm run dev</code>)
          </p>
        </Panel>
      )}

      {/* party: one card per pot */}
      {pots.length > 0 && (
        <nav className="flex flex-wrap gap-3" aria-label="plants">
          {pots.map((p) => {
            const on = p.id === pot?.id;
            return (
              <button
                key={p.id}
                onClick={() => setSelected(p.id)}
                aria-current={on}
                className={`px-box flex items-center gap-3 py-2 pr-4 pl-2 ${on ? "" : "opacity-70 hover:opacity-100"}`}
                style={
                  {
                    "--fill": on ? "var(--color-navy)" : "var(--color-shade)",
                    "--edge": on ? "var(--color-gold)" : "var(--color-slate)",
                  } as React.CSSProperties
                }
              >
                <PotPortrait mood={potMood(p, now)} scale={2} />
                <span className="text-left">
                  <span className="block font-pixel text-[9px] text-snow">{potLabel(p).toUpperCase()}</span>
                  <span className="mt-1 flex items-center gap-2 font-readout text-lg text-mist">
                    <Lamp on={p.online} size={6} /> {p.online ? "online" : "offline"}
                  </span>
                </span>
                {on && <span className="anim-blink font-pixel text-[10px] text-gold">◀</span>}
              </button>
            );
          })}
        </nav>
      )}

      {data && pots.length === 0 && (
        <Panel title="Waiting for players">
          <p className="font-readout text-2xl text-mist">
            No pots yet. They join as soon as one sends a reading <span className="anim-blink">_</span>
          </p>
        </Panel>
      )}

      {/* status / analytics for the selected plant */}
      {pot && data && (
        <div className="flex gap-2" role="tablist" aria-label="view">
          {(["status", "analytics"] as const).map((v) => (
            <button
              key={v}
              role="tab"
              aria-selected={view === v}
              onClick={() => (window.location.hash = v === "status" ? "" : v)}
              className="px-box px-4 py-2 font-pixel text-[9px]"
              style={
                {
                  "--fill": view === v ? "var(--color-gold)" : "var(--color-shade)",
                  color: view === v ? "var(--color-ink)" : "var(--color-mist)",
                } as React.CSSProperties
              }
            >
              {view === v ? "▶ " : ""}
              {v.toUpperCase()}
            </button>
          ))}
        </div>
      )}

      {pot && data && view === "analytics" && <Analytics pot={pot} now={now} />}

      {pot && data && view === "status" && (
        <>
          <div className="grid items-start gap-x-6 gap-y-8 lg:grid-cols-[300px_1fr]">
            <div className="space-y-3">
              <PlantCard pot={pot} now={now} memoryLimitBytes={data.memoryLimitBytes} presetLabel={presetLabel(pot.preset)} />
              {!pot.online && (
                <button className="w-full font-pixel text-[8px] text-ruby hover:text-ember" onClick={forget}>
                  REMOVE THIS PLANT
                </button>
              )}
            </div>
            <Readings pot={pot} />
          </div>

          <div className="grid items-start gap-x-6 gap-y-8 lg:grid-cols-2">
            <Personality key={pot.id} pot={pot} presets={data.presets} voices={data.voices} onSaved={refresh} />
            <Conversation
              pot={pot}
              limitBytes={data.memoryLimitBytes}
              names={Object.fromEntries(pots.map((p) => [p.id, potLabel(p)]))}
            />
          </div>
        </>
      )}

      {data && <PlantChat pots={pots} />}
    </main>
  );
}

// Which tab is open, kept in the address (#analytics) so it survives a reload
// and can be linked to.
function useView(): "status" | "analytics" {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener("hashchange", onChange);
      return () => window.removeEventListener("hashchange", onChange);
    },
    () => (window.location.hash === "#analytics" ? "analytics" : "status"),
    () => "status",
  );
}
