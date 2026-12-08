// Soil temperature as a slice of earth with a worm crawling through it.
// The warmer the soil, the faster the worm.
import Sprite from "../pixel/Sprite";
import { WORM_A, WORM_B } from "../pixel/sprites";
import { Offline } from "./Hydration";

const PEBBLES = [[12, 30], [60, 12], [96, 38], [140, 20], [176, 34], [210, 10]];

export default function SoilWorm({ soilTemp }: { soilTemp: number | null }) {
  if (soilTemp === null) return <Offline />;
  const seconds = Math.max(4, Math.min(28, 32 - soilTemp)); // one crossing
  const cold = soilTemp < 12;
  return (
    <div>
      <div
        className="relative h-16 overflow-hidden"
        style={{
          background: "linear-gradient(to bottom, var(--color-leaf) 0 6px, var(--color-clay) 6px 24px, var(--color-dirt) 24px)",
        }}
      >
        {PEBBLES.map(([x, y], i) => (
          <div key={i} className="absolute bg-slate" style={{ left: x, top: y, width: 6, height: 4 }} />
        ))}
        <div
          className="absolute top-8"
          style={{ animation: cold ? "none" : `px-crawl ${seconds}s steps(${Math.round(seconds * 4)}) infinite`, ["--track" as string]: "260px", left: cold ? 90 : 0 }}
        >
          <Sprite map={WORM_A} scale={4} className={cold ? "" : "anim-frame-a"} />
          {!cold && <Sprite map={WORM_B} scale={4} className="anim-frame-b absolute left-0 top-0" />}
        </div>
        {cold && <span className="anim-twinkle absolute left-[124px] top-5 font-readout text-xl text-ice">zz</span>}
      </div>
      <div className="mt-2 flex items-baseline justify-between font-readout">
        <span className="text-4xl">
          {soilTemp.toFixed(1)}
          <span className="text-2xl text-mist">°C</span>
        </span>
        <span className="text-2xl text-mist">{cold ? "WORM NAPPING" : soilTemp > 26 ? "WORM ZOOMING" : "WORM CRAWLING"}</span>
      </div>
    </div>
  );
}
