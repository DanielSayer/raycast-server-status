import type { Settings } from "./config";
import type { History } from "./checks";
export type Row = [string, string, boolean?];
export function rows(s: Settings, h: History, services: boolean): Row[] {
  const r = h.recent[0],
    m = r?.metrics;
  if (!services) {
    const result: Row[] = [
      [s.LABEL || "Server", r?.state ?? "Checking", r ? !!m : undefined],
    ];
    if (!m)
      return [
        ...result,
        ...(h.last
          ? [["Last online", new Date(h.last.at).toLocaleString()] as Row]
          : []),
      ];
    result.push(
      ["CPU", m.CPU ?? "—"],
      ["RAM", m.RAM ?? "—"],
      ["Disk /", m.Disk ?? "—"],
      ["Uptime", m.Uptime],
      ["Sensors", [m.Peak, m.Fan].filter(Boolean).join(" · ") || "—"],
    );
    return result;
  }
  const result: Row[] = [];
  for (const [name, c] of [
    ["Ready", r?.ready],
    ["Live", r?.live],
  ] as const) {
    if (c)
      result.push([
        result.length ? name : s.SERVICE || name,
        c.state + (c.ms != null ? " · " + c.ms + " ms" : ""),
        c.ok,
      ]);
  }
  for (const [key, title] of [
    ["WEB", "Web"],
    ["WORKER", "Worker"],
    ["Tunnel", "Tunnel"],
  ] as const) {
    if (!s[key === "Tunnel" ? "TUNNEL" : key]) continue;
    const value = m?.[key] ?? "unknown";
    result.push([
      title,
      value === "200" ? "Ready" : value,
      ["unknown", "running", "starting"].includes(value)
        ? undefined
        : value === "healthy" || value === "200",
    ]);
  }
  for (const unit of s.UNITS?.split(",") ?? []) {
    const state = m?.["Unit:" + unit];
    result.push([
      unit,
      state || "unknown",
      state ? state === "active" : undefined,
    ]);
  }
  if (!result.length) result.push(["No checks", "Open setup"]);
  return result;
}
