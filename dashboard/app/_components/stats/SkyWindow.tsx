// Light level as a little window onto the sky: night with stars, dusk,
// day with a drifting cloud, or blazing sun.
import Sprite from "../pixel/Sprite";
import { CLOUD, MOON, STAR, SUN_A, SUN_B } from "../pixel/sprites";
import { Offline } from "./Hydration";

const S = 4; // sprite scale
const STARS = [[4, 3], [14, 6], [24, 2], [33, 8], [9, 12], [29, 14]];

function tier(lux: number) {
  if (lux < 5) return { name: "NIGHT", sky: "var(--color-navy)", ground: "var(--color-ink)" };
  if (lux < 50) return { name: "DUSK", sky: "var(--color-plum)", ground: "var(--color-shade)" };
  if (lux < 1000) return { name: "DAY", sky: "var(--color-cobalt)", ground: "var(--color-teal)" };
  return { name: "BLAZING", sky: "var(--color-sky)", ground: "var(--color-leaf)" };
}

export default function SkyWindow({ lux }: { lux: number | null }) {
  if (lux === null) return <Offline />;
  const t = tier(lux);
  return (
    <div className="flex items-end gap-4">
      <div
        className="px-box relative overflow-hidden"
        style={{ width: 40 * S, height: 24 * S, "--fill": t.sky, "--edge": "var(--color-clay)" } as React.CSSProperties}
      >
        {t.name === "NIGHT" ? (
          <>
            {STARS.map(([x, y], i) => (
              <Sprite key={i} map={STAR} scale={2} className="anim-twinkle absolute" style={{ left: x! * S, top: y! * S, animationDelay: `${i * 0.4}s` }} />
            ))}
            <Sprite map={MOON} scale={S} className="absolute" style={{ right: 4 * S, top: 3 * S }} />
          </>
        ) : (
          <div className="absolute" style={{ right: 3 * S, top: t.name === "DUSK" ? 12 * S : 2 * S }}>
            <Sprite map={SUN_A} scale={t.name === "BLAZING" ? S : 3} className="anim-frame-slow-a" />
            <Sprite map={SUN_B} scale={t.name === "BLAZING" ? S : 3} className="anim-frame-slow-b absolute left-0 top-0" />
          </div>
        )}
        {t.name === "DAY" && (
          <div className="absolute left-0 top-3 w-full" style={{ animation: "px-drift 16s steps(40) infinite" }}>
            <Sprite map={CLOUD} scale={3} />
          </div>
        )}
        <div className="absolute bottom-0 left-0 w-full" style={{ height: 4 * S, background: t.ground }} />
        {/* window cross */}
        <div className="absolute top-0 h-full bg-clay" style={{ left: 20 * S - 4, width: 6 }} />
        <div className="absolute left-0 w-full bg-clay" style={{ top: 10 * S, height: 6 }} />
      </div>
      <div className="font-readout leading-none">
        <div className="text-5xl">{Math.round(lux)}</div>
        <div className="text-2xl text-mist">lux · {t.name}</div>
      </div>
    </div>
  );
}
