// Page theme: the palette colours, plus a few effects. Saved in this
// browser (localStorage) and applied by overriding the --color-* CSS
// variables from app/globals.css, so every panel and sprite follows along.

export type Theme = {
  colors: Record<string, string>; // palette name -> hex, e.g. ink: "#1a1c2c"
  scanlines: boolean;
  pattern: boolean; // checkerboard backdrop
  motion: boolean; // animations
};

const KEY = "pot-theme";
const EVENT = "pot-theme-change";

// Sweetie 16 (must match @theme in globals.css)
export const DEFAULT_COLORS: Record<string, string> = {
  ink: "#1a1c2c", void: "#0e0f19", shade: "#333c57", slate: "#566c86",
  mist: "#94b0c2", snow: "#f4f4f4", gold: "#ffcd75", lime: "#a7f070",
  leaf: "#38b764", teal: "#257179", navy: "#29366f", cobalt: "#3b5dc9",
  sky: "#41a6f6", ice: "#73eff7", plum: "#5d275d", ruby: "#b13e53",
  ember: "#ef7d57", clay: "#8a4836", dirt: "#5c3127",
};

export const DEFAULT_THEME: Theme = { colors: DEFAULT_COLORS, scanlines: true, pattern: true, motion: true };

// What each colour is mostly used for, grouped for the editor.
export const COLOR_GROUPS: { title: string; colors: { key: string; label: string }[] }[] = [
  {
    title: "Page",
    colors: [
      { key: "ink", label: "Background" },
      { key: "shade", label: "Panels" },
      { key: "void", label: "Boxes & screens" },
      { key: "mist", label: "Borders" },
      { key: "snow", label: "Text" },
      { key: "slate", label: "Dim text" },
    ],
  },
  {
    title: "Accents",
    colors: [
      { key: "lime", label: "Title" },
      { key: "gold", label: "Highlight" },
      { key: "leaf", label: "Go / online" },
      { key: "ruby", label: "Danger / angry" },
      { key: "ember", label: "Warm" },
      { key: "plum", label: "Mystic" },
    ],
  },
  {
    title: "World",
    colors: [
      { key: "sky", label: "Water" },
      { key: "ice", label: "Ice" },
      { key: "cobalt", label: "Day sky" },
      { key: "navy", label: "Night sky" },
      { key: "teal", label: "Leaf shadow" },
      { key: "clay", label: "Pot & soil" },
      { key: "dirt", label: "Deep soil" },
    ],
  },
];

export const THEME_PRESETS: { id: string; name: string; colors: Record<string, string> }[] = [
  { id: "sweetie", name: "Sweetie 16", colors: DEFAULT_COLORS },
  {
    id: "gameboy",
    name: "Pocket",
    colors: {
      ink: "#0f380f", void: "#0a2a0a", shade: "#306230", slate: "#6b8c1f", mist: "#8bac0f",
      snow: "#c4cfa1", gold: "#9bbc0f", lime: "#9bbc0f", leaf: "#8bac0f", teal: "#306230",
      navy: "#0f380f", cobalt: "#306230", sky: "#8bac0f", ice: "#9bbc0f", plum: "#306230",
      ruby: "#c4cfa1", ember: "#8bac0f", clay: "#306230", dirt: "#0f380f",
    },
  },
  {
    id: "midnight",
    name: "Midnight",
    colors: {
      ...DEFAULT_COLORS,
      ink: "#0d0b1f", void: "#07061a", shade: "#1f1b3d", slate: "#4b4880",
      mist: "#7f7fd5", snow: "#e8e6ff", gold: "#f9c74f", lime: "#90f1ef",
    },
  },
  {
    id: "sunset",
    name: "Sunset",
    colors: {
      ...DEFAULT_COLORS,
      ink: "#2d1b2e", void: "#1a0f1b", shade: "#4a2b45", slate: "#8f5a6b",
      mist: "#f2a65a", snow: "#fff1e0", gold: "#ffd166", lime: "#ff9f68",
    },
  },
  {
    id: "ocean",
    name: "Deep sea",
    colors: {
      ...DEFAULT_COLORS,
      ink: "#04202b", void: "#021219", shade: "#0b3a4a", slate: "#3a7486",
      mist: "#5fd3e8", snow: "#e0fbff", gold: "#ffe08a", lime: "#7ff2c9",
    },
  },
  {
    id: "amber",
    name: "Amber CRT",
    colors: {
      ...DEFAULT_COLORS,
      ink: "#120a00", void: "#080400", shade: "#2a1800", slate: "#8a5a00",
      mist: "#ffb000", snow: "#ffcc66", gold: "#ffb000", lime: "#ffd280",
    },
  },
];

export function loadTheme(): Theme {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Theme> | null;
    if (saved) return { ...DEFAULT_THEME, ...saved, colors: { ...DEFAULT_COLORS, ...saved.colors } };
  } catch {
    // broken or missing: use the default
  }
  return DEFAULT_THEME;
}

export function saveTheme(t: Theme) {
  localStorage.setItem(KEY, JSON.stringify(t));
  applyTheme(t);
  window.dispatchEvent(new Event(EVENT));
}

export function resetTheme() {
  localStorage.removeItem(KEY);
  applyTheme(DEFAULT_THEME);
  window.dispatchEvent(new Event(EVENT));
}

export function applyTheme(t: Theme) {
  const root = document.documentElement;
  for (const [k, v] of Object.entries(t.colors)) root.style.setProperty(`--color-${k}`, v);
  root.classList.toggle("no-scanlines", !t.scanlines);
  root.classList.toggle("no-pattern", !t.pattern);
  root.classList.toggle("no-motion", !t.motion);
}

// Runs before the page paints (see layout.tsx), so a saved theme shows up
// straight away instead of flashing the default colours first.
export const THEME_BOOT_SCRIPT = `(function(){try{var t=JSON.parse(localStorage.getItem(${JSON.stringify(KEY)}));if(!t)return;var r=document.documentElement;for(var k in t.colors||{})r.style.setProperty("--color-"+k,t.colors[k]);if(t.scanlines===false)r.classList.add("no-scanlines");if(t.pattern===false)r.classList.add("no-pattern");if(t.motion===false)r.classList.add("no-motion")}catch(e){}})();`;
