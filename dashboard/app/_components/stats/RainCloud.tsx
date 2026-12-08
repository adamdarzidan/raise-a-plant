// Humidity as a cloud: dry air = a small white puff, humid = a grey cloud
// raining harder the higher it goes.
import Sprite, { recolor } from "../pixel/Sprite";
import { CLOUD, DROP } from "../pixel/sprites";
import { Offline } from "./Hydration";

const GREY = recolor(CLOUD, { w: "L", L: "G" });

export default function RainCloud({ humidity }: { humidity: number | null }) {
  if (humidity === null) return <Offline />;
  const drops = Math.round(Math.max(0, Math.min(100, humidity)) / 20); // 0-5 rain columns
  const label = humidity < 30 ? "DRY AIR" : humidity < 60 ? "COMFY" : "MUGGY";
  return (
    <div className="flex items-end gap-4">
      <div className="relative" style={{ width: 16 * 5, height: 64 }}>
        <Sprite map={humidity >= 60 ? GREY : CLOUD} scale={5} className="anim-sway relative z-10" />
        {Array.from({ length: drops }, (_, i) => (
          <Sprite
            key={i}
            map={DROP}
            scale={2}
            className="absolute"
            style={{ left: 4 + i * 15, top: 30, animation: `px-fall ${0.9 + (i % 2) * 0.3}s steps(5) infinite`, animationDelay: `${i * 0.23}s` }}
          />
        ))}
      </div>
      <div className="font-readout leading-none">
        <div className="text-5xl">
          {Math.round(humidity)}
          <span className="text-2xl text-mist">%</span>
        </div>
        <div className="text-2xl text-mist">{label}</div>
      </div>
    </div>
  );
}
