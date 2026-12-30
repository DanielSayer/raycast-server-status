import type { Settings } from "./config";
import { linux, type Metrics } from "./linux";
export type Check = { state: string; ms?: number; ok: boolean };
export async function check(
  url?: string,
  request = fetch,
): Promise<Check | undefined> {
  if (!url) return;
  try {
    const target = new URL(url);
    if (target.protocol !== "https:" || target.username || target.password)
      throw Error("config");
    const start = Date.now();
    const response = await request(target, {
      redirect: "manual",
      signal: AbortSignal.timeout(4500),
    });
    void response.body?.cancel().catch(() => {});
    return {
      state: String(response.status),
      ok: response.ok,
      ms: Date.now() - start,
    };
  } catch (error) {
    return {
      state:
        (error instanceof TypeError && error.message === "Invalid URL") ||
        String(error) === "Error: config"
          ? "Invalid URL"
          : String(error).includes("Timeout")
            ? "Timeout"
            : "Unavailable",
      ok: false,
    };
  }
}
export type Reading = {
  at: number;
  state: string;
  metrics?: Metrics;
  ready?: Check;
  live?: Check;
  process?: Check;
};
export async function sample(s: Settings): Promise<Reading> {
  const [host, ready, live, process] = await Promise.all([
    linux(s),
    check(s.READY),
    check(s.LIVE),
    check(s.PROCESS),
  ]);
  return { ...host, ready, live, process, at: Date.now() };
}
export type History = { recent: Reading[]; last?: Reading; publicAt?: number };
export function append(old: History, next: Reading): History {
  const probes = [next.ready, next.live, next.process].filter(Boolean);
  return {
    recent: [next, ...old.recent].slice(0, 12),
    last: next.metrics ? next : old.last,
    publicAt:
      probes.length && probes.every((c) => c?.ok) ? next.at : old.publicAt,
  };
}
