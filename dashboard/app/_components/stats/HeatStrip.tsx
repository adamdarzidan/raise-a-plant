// Air temperature as a strip of coloured tiles from freezing to scorching,
// with a marker bouncing over the current one. Snow falls when it's cold,
// a flame flickers when it's hot.
import Sprite from "../pixel/Sprite";
import { FLAME_A, FLAME_B, SNOWFLAKE } from "../pixel/sprites";
import { Offline } from "./Hydration";

const TILES = [
  "var(--color-navy)", "var(--color-cobalt)", "var(--color-sky)", "var(--color-ice)",
  "var(--color-lime)", "var(--color-leaf)", "var(--color-gold)", "var(--color-ember)",
  "var(--color-ruby)", "var(--color-plum)",
];
const MIN = 0, MAX = 40; // °C across the strip

export default function HeatStrip({ temp }: { temp: number | null }) {
  if (temp === null) return <Offline />;
  const i = Math.max(0, Math.min(TILES.length - 1, Math.floor(((temp - MIN) / (MAX - MIN)) * TILES.length)));
  const cold = temp < 15, hot = temp > 28;
  return (
    <div>
      <div className="flex items-end justify-between">
        <div className="font-readout leading-none">
          <span className="text-5xl" style={{ color: TILES[i] }}>{temp.toFixed(1)}</span>
          <span className="ml-1 text-2xl text-mist">°C</span>
        </div>
        <div className="relative h-10 w-10">
          {cold && <Sprite map={SNOWFLAKE} scale={4} className="absolute" style={{ animation: "px-fall 2s steps(6) infinite" }} />}
          {hot && (
            <>
              <Sprite map={FLAME_A} scale={5} className="anim-frame-a absolute" />
              <Sprite map={FLAME_B} scale={5} className="anim-frame-b absolute" />
            </>
          )}
        </div>
      </div>
      <div className="mt-3 flex gap-[3px]">
        {TILES.map((c, n) => (
          <div key={n} className="relative h-5 flex-1" style={{ background: c, opacity: n <= i ? 1 : 0.3 }}>
            {n === i && <span className="anim-bob absolute -top-5 left-1/2 -translate-x-1/2 font-pixel text-[10px] text-snow">▼</span>}
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between font-readout text-lg text-slate">
        <span>{MIN}°</span>
        <span>{MAX}°</span>
      </div>
    </div>
  );
}
