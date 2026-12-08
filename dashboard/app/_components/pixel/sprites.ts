// Pixel art for the dashboard. Colour letters: see Sprite.tsx.

export const DROP = [
  "...k...",
  "..ksk..",
  ".kcssk.",
  "kcsssbk",
  "kcsssbk",
  "ksssbbk",
  ".kssbk.",
  "..kkk..",
];
const FILL = new Set(["s", "c", "b"]);
// fromRow: rows above this are drained
export const drainedDrop = (fromRow: number) =>
  DROP.map((row, y) => (y >= fromRow ? row : [...row].map((c) => (FILL.has(c) ? "K" : c)).join("")));

export const HEART = [
  ".rr.rr.",
  "rwrrrrr",
  "rrrrrrr",
  ".rrrrr.",
  "..rrr..",
  "...r...",
];

export const STAR = [".w.", "www", ".w."];

export const SUN_A = [
  "......y......",
  "......y......",
  "..y.......y..",
  "...y.ooo.y...",
  "....oyyyo....",
  "...oyyyyyo...",
  "yy.oyywyyo.yy",
  "...oyyyyyo...",
  "....oyyyo....",
  "...y.ooo.y...",
  "..y.......y..",
  "......y......",
  "......y......",
];
export const SUN_B = SUN_A.map((row, y) =>
  y === 0 || y === 12 || y === 2 || y === 10
    ? "............."
    : y === 6
      ? ".y.oyywyyo.y."
      : row,
);

export const MOON = [
  "..wwww..",
  ".wwww...",
  "wwwL....",
  "wwwL....",
  "wwwL....",
  "wwwwL...",
  ".wwwwww.",
  "..wwww..",
];

export const CLOUD = [
  "......wwww......",
  "....wwwwwwww....",
  "..wwwwwwwwwwwww.",
  ".wwwwwwwwwwwwwww",
  "wwwwwwwwwwwwwwww",
  "LLwwwwwwwwwwwwLL",
  ".LLLLLLLLLLLLLL.",
];

export const SNOWFLAKE = [
  "...w...",
  ".w.w.w.",
  "..www..",
  "wwwcwww",
  "..www..",
  ".w.w.w.",
  "...w...",
];

export const FLAME_A = [
  "...o...",
  "..oo...",
  "..oyo.o",
  ".oyyoo.",
  "oyywyo.",
  "oyyyyo.",
  ".oyyo..",
];
export const FLAME_B = FLAME_A.map((r) => [...r].reverse().join(""));

export const WORM_A = [
  "..ooo.....",
  ".o...o..oo",
  "o.....oowk",
];
export const WORM_B = [
  "..........",
  "........oo",
  "oooooooowk",
];

export const LEAVES = [
  "..........ll..........",
  ".........lggl.........",
  "....ll...lggl...ll....",
  "...lggl..tggt..lggl...",
  "..lgggtl..gg..ltgggl..",
  "..tggggt..gg..tggggt..",
  "...ttggtt.gg.ttggtt...",
  ".....tttggggggttt.....",
  ".........tggt.........",
  ".........tggt.........",
];

// The pot (22 x 15). Its screen is the K area: 14 x 7 at x=4, y=5.
const potRow = (inset: number, inside: string) =>
  ".".repeat(inset) + "k" + inside + "k" + ".".repeat(inset);
export const POT = [
  "." + "k".repeat(20) + ".",
  potRow(0, "o".repeat(20)),
  potRow(0, "B".repeat(20)),
  "." + "k".repeat(20) + ".",
  potRow(1, "o".repeat(18)),
  ...Array.from({ length: 7 }, () => potRow(1, "oo" + "K".repeat(14) + "oo")),
  potRow(1, "o".repeat(18)),
  potRow(2, "B".repeat(16)),
  ".." + "k".repeat(18) + "..",
];
export const POT_SCREEN = { x: 4, y: 5, w: 14, h: 7 };

export const ZZZ = [
  "wwww",
  "..w.",
  ".w..",
  "wwww",
];

export const SPARKLE = [".y.", "yyy", ".y."];

// ---- personality icons (class select) ----
export const PRESET_ICONS: Record<string, string[]> = {
  villain: [
    "r......r",
    "rr....rr",
    ".rrrrrr.",
    "rrwrrwrr",
    "rrrrrrrr",
    "rwwwwwwr",
    ".rwrwrw.",
    "..rrrr..",
  ],
  mad: FLAME_A,
  happy: SUN_A,
  sad: [
    "..LLLL..",
    ".LLLLLL.",
    "LLLLLLLL",
    "GGGGGGGG",
    "........",
    ".s..s..s",
    "s..s..s.",
  ],
  scared: DROP,
  grumpy: [
    "...LL..LL...",
    ".LLLLLLLLLL.",
    "LLLLL..LLLLL",
    "LL........LL",
  ],
  zen: [
    ".....r.....",
    "....rrr....",
    ".r..rrr..r.",
    ".rr.rrr.rr.",
    "..rrrrrrr..",
    "ggggggggggg",
  ],
  diva: [
    "y..y..y",
    "yy.y.yy",
    "yyyyyyy",
    "yrywyry",
    "yyyyyyy",
  ],
  pirate: [
    ".wwwww.",
    "wwwwwww",
    "wkkwkkw",
    "wkkwkkw",
    "wwwkwww",
    ".wwwww.",
    ".w.w.w.",
  ],
  shakespeare: [
    ".......w",
    "......ww",
    ".....wwL",
    "....wwL.",
    "...wwL..",
    "..wwL...",
    ".kL.....",
    "k.......",
  ],
  custom: [
    ".yyyy.",
    "yy..yy",
    "....yy",
    "...yy.",
    "..yy..",
    "......",
    "..yy..",
  ],
};
