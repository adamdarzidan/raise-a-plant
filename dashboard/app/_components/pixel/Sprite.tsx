// Draws pixel art from a text map: one character per pixel, "." = clear.
// Letters are palette colours (see --px-* in globals.css):
//   k ink  p plum  r ruby  o ember  y gold  l lime  g leaf  t teal
//   n navy b cobalt s sky  c ice   w snow  L mist  G slate d shade
//   B clay D dirt  K void
// Example: <Sprite map={[".r.", "rrr", ".r."]} scale={4} />

type Props = {
  map: string[];
  scale?: number; // screen pixels per sprite pixel
  className?: string;
  style?: React.CSSProperties;
  title?: string;
  flip?: boolean; // mirror left-right
};

export default function Sprite({ map, scale = 4, className, style, title, flip }: Props) {
  const h = map.length;
  const w = Math.max(...map.map((r) => r.length));
  const rects: React.ReactNode[] = [];
  map.forEach((row, y) => {
    // merge runs of the same colour into one rect
    let x = 0;
    while (x < row.length) {
      const ch = row[x]!;
      let end = x + 1;
      while (end < row.length && row[end] === ch) end++;
      if (ch !== "." && ch !== " ") {
        rects.push(<rect key={`${x},${y}`} x={x} y={y} width={end - x} height={1} fill={`var(--px-${ch})`} />);
      }
      x = end;
    }
  });
  return (
    <svg
      width={w * scale}
      height={h * scale}
      viewBox={`0 0 ${w} ${h}`}
      shapeRendering="crispEdges"
      className={className}
      style={{ ...style, transform: flip ? `scaleX(-1) ${style?.transform ?? ""}` : style?.transform }}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {rects}
    </svg>
  );
}

// Swap colours in a map, e.g. recolor(CLOUD, { w: "L", L: "G" }) = rain cloud
export function recolor(map: string[], swap: Record<string, string>) {
  return map.map((row) => [...row].map((c) => swap[c] ?? c).join(""));
}
