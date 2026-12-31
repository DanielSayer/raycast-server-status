import type { Settings } from "./config";
import type { Check, History, Reading } from "./checks";

export type Health = "ok" | "down" | "unknown";
export type Service = {
  id: string;
  name: string;
  kind: "http" | "container" | "tunnel" | "unit";
  health: Health;
  text: string;
  ms?: number;
  url?: string;
};

const http = (c?: Check): Pick<Service, "health" | "text" | "ms"> => {
  if (!c) return { health: "unknown", text: "Not checked" };
  if (c.state === "429") return { health: "unknown", text: "Rate limited" };
  if (c.ok) return { health: "ok", text: "Up", ms: c.ms };
  return {
    health: "down",
    text: /^\d+$/.test(c.state) ? "HTTP " + c.state : c.state,
  };
};

const container = (state?: string): Pick<Service, "health" | "text"> => {
  if (!state || state === "unknown")
    return { health: "unknown", text: "Not checked" };
  if (state === "healthy") return { health: "ok", text: "Healthy" };
  if (state === "running")
    return { health: "ok", text: "Running, no health check" };
  if (state === "starting") return { health: "unknown", text: "Starting" };
  return { health: "down", text: capital(state) };
};

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

/** Every configured check except the one-shot startup unit, most important first. */
export function services(s: Settings, r?: Reading): Service[] {
  const m = r?.metrics;
  const result: Service[] = [];
  for (const [key, name, c] of [
    ["READY", "Website", r?.ready],
    ["LIVE", "Web server", r?.live],
    ["PROCESS", "Worker", r?.process],
  ] as const) {
    if (!s[key]) continue;
    result.push({
      id: key,
      name: result.length ? name : s.SERVICE || name,
      kind: "http",
      url: s[key],
      ...http(c),
    });
  }
  // Live endpoints supersede container state, matching the probe in linux.ts.
  if (s.WEB && !(s.PROCESS && s.LIVE))
    result.push({
      id: "WEB",
      name: "Web container",
      kind: "container",
      ...container(m?.WEB),
    });
  if (s.WORKER && !s.PROCESS)
    result.push({
      id: "WORKER",
      name: "Worker container",
      kind: "container",
      ...container(m?.WORKER),
    });
  if (s.TUNNEL) {
    const code = m?.Tunnel;
    result.push({
      id: "TUNNEL",
      name: "Tunnel",
      kind: "tunnel",
      health: !code ? "unknown" : code === "200" ? "ok" : "down",
      text: !code
        ? "Not checked"
        : code === "200"
          ? "Connected"
          : code === "000"
            ? "No response"
            : "HTTP " + code,
    });
  }
  for (const unit of s.UNITS?.split(",") ?? []) {
    if (unit === s.STARTUP_UNIT) continue;
    const state = m?.["Unit:" + unit];
    result.push({
      id: "Unit:" + unit,
      name: unit.replace(/\.service$/, "").replace(/\.timer$/, " timer"),
      kind: "unit",
      health: !state ? "unknown" : state === "active" ? "ok" : "down",
      text: !state
        ? "Not checked"
        : state !== "active"
          ? capital(state)
          : unit.endsWith(".timer")
            ? "Scheduled"
            : "Running",
    });
  }
  return result;
}

export function startup(s: Settings, r?: Reading) {
  const unit = s.STARTUP_UNIT;
  if (!unit || !s.UNITS?.split(",").includes(unit)) return;
  const state = r?.metrics?.["Unit:" + unit];
  const recovered =
    state === "failed" &&
    r?.ready?.ok &&
    ![r.live, r.process].some((c) => c && !c.ok);
  return {
    name: unit.replace(/\.service$/, ""),
    text: recovered
      ? "Failed at boot, up now"
      : state === "active"
        ? "Started"
        : state
          ? capital(state)
          : "Not checked",
  };
}

export type Gauge = {
  id: string;
  title: string;
  value: string;
  fraction: number;
  level: "normal" | "high" | "critical";
};

export function gauges(m: Reading["metrics"]): Gauge[] {
  return (
    [
      ["Peak", "Temp", 80, 90],
      ["RAM", "Memory", 85, 95],
      ["Disk", "Disk", 80, 90],
      ["CPU", "CPU", 85, 95],
    ] as const
  ).flatMap(([id, title, high, critical]) => {
    const value = m?.[id];
    const n = parseFloat(value ?? "");
    if (!value || Number.isNaN(n)) return [];
    return {
      id,
      title,
      value,
      fraction: Math.min(1, Math.max(0, n / 100)),
      level: n >= critical ? "critical" : n >= high ? "high" : "normal",
    };
  });
}

/** Drops leading zero units and minutes once a server has been up for days. */
export function uptime(raw?: string) {
  const [, d, h, m] = raw?.match(/^(\d+)d (\d+)h (\d+)m$/) ?? [];
  if (!m) return raw;
  return +d ? `${d}d ${h}h` : +h ? `${h}h ${m}m` : `${m}m`;
}

export function clock(at: number, now = Date.now()) {
  const date = new Date(at);
  const time = date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  return date.toDateString() === new Date(now).toDateString()
    ? time
    : date.toLocaleDateString([], { day: "numeric", month: "short" }) +
        " " +
        time;
}

export const serverName = (s: Settings) => s.LABEL || "server";

/** Why the host has no current metrics, or undefined when it is connected or unset. */
export function disconnected(s: Settings, h: History) {
  const r = h.recent[0];
  if (!s.HOST || !r || r.metrics) return;
  return {
    title: "Can't connect to " + serverName(s),
    text: r.state,
    lastSeen: h.last?.at,
  };
}

export type Outage = {
  id: string;
  name: string;
  text: string;
  from: number;
  to?: number;
};

/** Outages in the saved readings, newest first. Those without an end are ongoing. */
export function outages(s: Settings, h: History): Outage[] {
  const open = new Map<string, Outage>();
  const all: Outage[] = [];
  for (const r of [...h.recent].reverse()) {
    const states = services(s, r).map(({ id, name, health, text }) => ({
      id,
      name,
      health,
      text,
    }));
    if (s.HOST)
      states.push({
        id: "HOST",
        name: capital(serverName(s)),
        health: r.metrics ? "ok" : "down",
        text: r.state,
      });
    for (const { id, name, health, text } of states) {
      const current = open.get(id);
      if (health === "down" && !current) {
        const outage = { id, name, text, from: r.at };
        open.set(id, outage);
        all.push(outage);
      } else if (health === "ok" && current) {
        current.to = r.at;
        open.delete(id);
      }
    }
  }
  return all.reverse();
}

export type Line = {
  id: string;
  title: string;
  text: string;
  health: Health;
};

/**
 * The services card lists exceptions only. No lines means every check passed.
 * Checks that did not run are counted, so they are never mistaken for passes.
 */
export function exceptions(s: Settings, h: History): Line[] {
  const all = services(s, h.recent[0]);
  const down = all.filter((x) => x.health === "down");
  const unknown = all.filter((x) => x.health === "unknown");
  const ok = all.length - down.length - unknown.length;
  if (ok === all.length) return [];
  const lines: Line[] = down.map((x) => ({
    id: x.id,
    title: x.name,
    text: x.text,
    health: "down",
  }));
  if (unknown.length === 1)
    lines.push({
      id: "unknown",
      title: unknown[0].name,
      text: unknown[0].text,
      health: "unknown",
    });
  else if (unknown.length)
    lines.push({
      id: "unknown",
      title: unknown.length + " not checked",
      text: disconnected(s, h)?.text ?? "",
      health: "unknown",
    });
  if (ok)
    lines.push({
      id: "ok",
      title: ok + (ok === 1 ? " other up" : " others up"),
      text: "",
      health: "ok",
    });
  return lines;
}

/** Recent response times of one public check, oldest first. */
export function latency(h: History, id: string): number[] {
  const key = ({ READY: "ready", LIVE: "live", PROCESS: "process" } as const)[
    id
  ];
  if (!key) return [];
  return h.recent
    .slice(0, 30)
    .flatMap((r) => (r[key]?.ok ? (r[key].ms ?? []) : []))
    .reverse();
}
