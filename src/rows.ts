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
    [s.PROCESS ? "Web" : "Live", r?.live],
    ["Worker", r?.process],
  ] as const) {
    if (c)
      result.push([
        result.length ? name : s.SERVICE || name,
        c.state === "429"
          ? "Rate limited"
          : c.state + (c.ms != null ? " · " + c.ms + " ms" : ""),
        c.state === "429" ? undefined : c.ok,
      ]);
  }
  for (const [key, title] of [
    ["WEB", "Web"],
    ["WORKER", "Worker"],
    ["Tunnel", "Tunnel"],
  ] as const) {
    if (!s[key === "Tunnel" ? "TUNNEL" : key]) continue;
    if (s.PROCESS && (key === "WORKER" || (key === "WEB" && s.LIVE))) continue;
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
    if (unit === s.STARTUP_UNIT) continue;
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

export function startupDiagnostic(s: Settings, h: History): Row[] {
  if (!s.STARTUP_UNIT || !s.UNITS?.split(",").includes(s.STARTUP_UNIT))
    return [];
  const current = h.recent[0];
  const state = current?.metrics?.["Unit:" + s.STARTUP_UNIT];
  const recovered =
    state === "failed" &&
    current?.ready?.ok &&
    ![current.live, current.process].some((check) => check && !check.ok);
  return [
    [
      s.STARTUP_UNIT,
      recovered ? "Startup failed · currently ready" : state || "unknown",
    ],
  ];
}
