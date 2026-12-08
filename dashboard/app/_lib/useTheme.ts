"use client";

import { useMemo, useSyncExternalStore } from "react";
import { DEFAULT_THEME, loadTheme } from "./theme";

const subscribe = (cb: () => void) => {
  window.addEventListener("pot-theme-change", cb);
  window.addEventListener("storage", cb); // changed in another tab
  return () => {
    window.removeEventListener("pot-theme-change", cb);
    window.removeEventListener("storage", cb);
  };
};

// The saved theme, kept in sync when it changes.
export function useTheme() {
  const raw = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem("pot-theme") ?? "",
    () => "", // while Next pre-renders: the default theme
  );
  return useMemo(() => (raw ? loadTheme() : DEFAULT_THEME), [raw]);
}
