// Small helpers shared by the analytics widgets.

const HOUR = 3600_000;

// 53.4 -> "2d 5h", 3.2 -> "3h 12m", 0.4 -> "24m"
export function duration(hours: number) {
  const h = Math.abs(hours);
  if (h >= 48) return `${Math.floor(h / 24)}d ${Math.round(h % 24)}h`;
  if (h >= 1) return `${Math.floor(h)}h ${Math.round((h % 1) * 60)}m`;
  return `${Math.max(1, Math.round(h * 60))}m`;
}

export const ago = (ts: number, now: number) => `${duration((now - ts) / HOUR)} ago`;

export const dayLabel = (ts: number) =>
  new Date(ts).toLocaleDateString(undefined, { weekday: "short", day: "numeric" });

export const dateTime = (ts: number) =>
  new Date(ts).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

// "2026-12-06" (local day from the server) -> a Date at local midnight
export const parseDay = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y!, m! - 1, d!);
};
