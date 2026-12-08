// The plant as a pixel character: leaves on top of a terracotta pot whose
// screen shows the same face as the real pot. Each mood adds its own effect
// (shaking when angry, hearts when in love, zzz when asleep...) and the
// screen glows in the pot's mood-light colour.

import { MOOD_COLOR } from "../../_lib/mood";
import { faceFor } from "./faces";
import Sprite from "./Sprite";
import { HEART, LEAVES, POT, POT_SCREEN, SPARKLE, ZZZ, DROP, SNOWFLAKE } from "./sprites";

const W = 22; // sprite width in pixels

export default function PotPortrait({
  mood,
  scale = 6,
  talking = false, // bounce, like it's speaking
}: {
  mood: string;
  scale?: number;
  talking?: boolean;
}) {
  const color = MOOD_COLOR[mood] ?? "var(--color-mist)";
  const s = scale;
  const leavesH = LEAVES.length;
  const shake = mood === "angry" || mood === "furious" || mood === "scared" || mood === "cold";
  const wilted = mood === "thirsty" || mood === "hot";
  const bounce = talking || mood === "excited" || mood === "laughing";

  return (
    <div
      className={`relative ${shake ? "anim-shake" : bounce ? "anim-bob-fast" : "anim-bob"}`}
      style={{
        width: W * s,
        height: (leavesH + POT.length) * s,
        animationDuration: mood === "furious" ? "0.1s" : undefined,
      }}
      role="img"
      aria-label={`plant feeling ${mood}`}
    >
      {/* leaves (droop and fade when thirsty or hot) */}
      <div
        className={wilted ? "" : "anim-sway"}
        style={{
          position: "absolute",
          top: wilted ? 2 * s : 0,
          filter: wilted ? "saturate(0.35) brightness(0.85)" : undefined,
        }}
      >
        <Sprite map={LEAVES} scale={s} />
      </div>

      {/* pot + face */}
      <div style={{ position: "absolute", top: leavesH * s }}>
        <Sprite map={POT} scale={s} />
        <div
          className={mood === "excited" ? "anim-rainbow" : mood === "furious" ? "anim-flicker" : ""}
          style={{
            position: "absolute",
            left: POT_SCREEN.x * s,
            top: POT_SCREEN.y * s,
            width: POT_SCREEN.w * s,
            height: POT_SCREEN.h * s,
            boxShadow: `0 0 ${2 * s}px ${color}, inset 0 0 ${s}px ${color}`,
            background: `color-mix(in srgb, ${color} 12%, var(--color-void))`,
          }}
        >
          <Sprite map={faceFor(mood).map((r) => r.replace(/w/g, mood === "angry" || mood === "furious" ? "o" : "w"))} scale={s} />
        </div>
      </div>

      <Effects mood={mood} s={s} />
    </div>
  );
}

// Little particles around the plant for some moods
function Effects({ mood, s }: { mood: string; s: number }) {
  const at = (x: number, y: number, delay = 0, anim = "px-rise 1.8s steps(6) infinite"): React.CSSProperties => ({
    position: "absolute",
    left: x * s,
    top: y * s,
    animation: anim,
    animationDelay: `${delay}s`,
  });
  const small = Math.max(2, Math.round(s / 2));
  switch (mood) {
    case "love":
      return (
        <>
          <Sprite map={HEART} scale={small} style={at(0, 10)} />
          <Sprite map={HEART} scale={small} style={at(18, 6, 0.9)} />
        </>
      );
    case "sleepy":
      return (
        <>
          <Sprite map={ZZZ} scale={small} style={at(18, 8)} />
          <Sprite map={ZZZ} scale={small + 1} style={at(20, 4, 0.9)} />
        </>
      );
    case "excited":
    case "laughing":
    case "happy":
      return (
        <>
          <Sprite map={SPARKLE} scale={small} style={at(1, 6, 0, "px-twinkle 1.2s steps(1) infinite")} />
          <Sprite map={SPARKLE} scale={small} style={at(20, 12, 0.5, "px-twinkle 1.2s steps(1) infinite")} />
        </>
      );
    case "hot":
    case "scared":
    case "embarrassed":
      return <Sprite map={DROP} scale={Math.max(1, small - 1)} style={at(19, 11, 0, "px-fall 1.4s steps(5) infinite")} />;
    case "cold":
      return (
        <>
          <Sprite map={SNOWFLAKE} scale={small} style={at(0, 2, 0, "px-fall 2.2s steps(6) infinite")} />
          <Sprite map={SNOWFLAKE} scale={small} style={at(19, 0, 1.1, "px-fall 2.2s steps(6) infinite")} />
        </>
      );
    case "thirsty":
      return (
        <div style={{ ...at(17, 1, 0, "px-blink 1s steps(1) infinite") }}>
          <Sprite map={DROP} scale={small} />
        </div>
      );
    case "angry":
    case "furious":
      return (
        <span
          className="anim-blink font-pixel text-ruby"
          style={{ position: "absolute", left: 18 * s, top: 0, fontSize: 4 * s, animationDuration: "0.6s" }}
        >
          #
        </span>
      );
    case "confused":
      return (
        <span className="anim-bob font-pixel text-gold" style={{ position: "absolute", left: 19 * s, top: 0, fontSize: 4 * s }}>
          ?
        </span>
      );
    case "surprised":
      return (
        <span className="anim-bob-fast font-pixel text-gold" style={{ position: "absolute", left: 19 * s, top: 0, fontSize: 4 * s }}>
          !
        </span>
      );
    default:
      return null;
  }
}
