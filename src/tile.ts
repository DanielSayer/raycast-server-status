export type Tone = "normal" | "high" | "critical";
export type Tile = {
  label: string;
  value: string;
  tone?: Tone;
  /** Small text along the bottom, such as when an outage began. */
  note?: string;
  /** Fills a pie on the right, from 0 to 1. */
  fraction?: number;
  /** Draws a line along the bottom, oldest first. */
  trend?: number[];
  /** Fades a reading that is not current. */
  stale?: boolean;
};

const themes = {
  dark: { ink: "#ffffff", high: "#ff9f43", critical: "#ff6b6b" },
  light: { ink: "#1a1a1a", high: "#b85c00", critical: "#c92a2a" },
};
const LEFT = 24;
const WIDTH = 272;

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const clip = (text: string, length: number) =>
  text.length > length ? text.slice(0, length - 1).trimEnd() + "…" : text;

/** A 16:9 card. Raycast draws grid items from images, so the text is part of the picture. */
export function svg(t: Tile, theme: keyof typeof themes): string {
  const colors = themes[theme];
  const accent = !t.tone || t.tone === "normal" ? undefined : colors[t.tone];
  const value = clip(t.value, 24);
  const size = Math.min(42, Math.floor(WIDTH / (value.length * 0.56)));
  const parts = [
    accent
      ? `<rect width="320" height="180" fill="${accent}" fill-opacity="0.14"/>`
      : "",
    `<text x="${LEFT}" y="46" font-size="22" fill-opacity="0.6">${escape(clip(t.label, 23))}</text>`,
    `<text x="${LEFT}" y="98" font-size="${size}" font-weight="600"${accent ? ` fill="${accent}"` : ""}>${escape(value)}</text>`,
  ];
  if (t.note)
    parts.push(
      `<text x="${LEFT}" y="150" font-size="20" fill-opacity="0.6">${escape(clip(t.note, 26))}</text>`,
    );
  else if (t.fraction !== undefined) {
    // A circle stroked to its centre fills like a pie, clockwise from the top.
    const turn = 2 * Math.PI * 25;
    const filled = turn * Math.min(1, Math.max(0, t.fraction));
    parts.push(
      `<circle cx="246" cy="90" r="50" fill-opacity="0.14"/>`,
      `<circle cx="246" cy="90" r="25" fill="none" stroke="${accent ?? colors.ink}" stroke-opacity="${accent ? 1 : 0.8}" stroke-width="50" stroke-dasharray="${filled.toFixed(1)} ${turn.toFixed(1)}" transform="rotate(-90 246 90)"/>`,
    );
  } else if (t.trend && t.trend.length > 1) {
    const { trend } = t;
    // From zero, so ordinary jitter stays small and a real slowdown stands out.
    const max = Math.max(...trend, 1);
    const points = trend.map(
      (n, i) =>
        `${(LEFT + (WIDTH * i) / (trend.length - 1)).toFixed(1)},${(156 - (36 * n) / max).toFixed(1)}`,
    );
    parts.push(
      `<polyline points="${points.join(" ")}" fill="none" stroke="${colors.ink}" stroke-opacity="0.5" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`,
    );
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 320 180" font-family="Inter, 'Segoe UI Variable Text', 'Segoe UI', sans-serif" fill="${colors.ink}"${t.stale ? ' opacity="0.55"' : ""}>${parts.join("")}</svg>`;
}

const uri = (text: string) =>
  "data:image/svg+xml;base64," + Buffer.from(text).toString("base64");
export const tile = (t: Tile) => ({
  source: { light: uri(svg(t, "light")), dark: uri(svg(t, "dark")) },
});
