// Soil moisture as a row of water drops, like hearts in an adventure game.
import Sprite from "../pixel/Sprite";
import { DROP, drainedDrop } from "../pixel/sprites";

const DRY = 400, SOGGY = 1800; // same as the pot (firmware/src/lcd.cpp)
const EMPTY = drainedDrop(99), HALF = drainedDrop(4);

export default function Hydration({ moisture }: { moisture: number | null }) {
  if (moisture === null) return <Offline />;
  const level = Math.max(0, Math.min(10, ((moisture - 200) / 1800) * 10));
  const thirsty = moisture < DRY;
  const status = thirsty ? "THIRSTY!" : moisture > SOGGY ? "SOGGY" : level > 6 ? "QUENCHED" : "OK";
  return (
    <div>
      <div className="flex flex-wrap gap-1">
        {Array.from({ length: 10 }, (_, i) => (
          <Sprite
            key={i}
            map={level >= i + 1 ? DROP : level >= i + 0.5 ? HALF : EMPTY}
            scale={3}
            className={thirsty && i < 2 ? "anim-blink" : ""}
          />
        ))}
      </div>
      <div className="mt-2 flex items-baseline justify-between font-readout text-2xl">
        <span className={thirsty ? "anim-blink text-ruby" : "text-ice"}>{status}</span>
        <span className="text-mist">{moisture}</span>
      </div>
    </div>
  );
}

export function Offline() {
  return <p className="font-readout text-2xl text-slate">-- NO SIGNAL --</p>;
}
