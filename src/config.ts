import { execFile } from "node:child_process";
import { promisify } from "node:util";
export const run = promisify(execFile);
export type Settings = Partial<
  Record<
    | "HOST"
    | "USER"
    | "PORT"
    | "IDENTITY"
    | "LABEL"
    | "SERVICE"
    | "READY"
    | "LIVE"
    | "PROCESS"
    | "STARTUP_UNIT"
    | "WEB"
    | "WORKER"
    | "UNITS"
    | "TUNNEL",
    string
  >
>;
export async function settings(): Promise<Settings> {
  // The launcher can predate changes to the user's persistent environment.
  const values: Record<string, string> = {};
  try {
    const { stdout } = await run(
      "reg.exe",
      ["query", "HKCU\\Environment", "/f", "RAY_SERVER_*", "/v"],
      { windowsHide: true, timeout: 1500 },
    );
    for (const line of stdout.split(/\r?\n/)) {
      const match = line.match(/^\s*RAY_SERVER_(\w+)\s+REG_SZ\s+(.+)$/i);
      if (match) values[match[1].toUpperCase()] = match[2].trim();
    }
  } catch {
    /* Use inherited settings if registry access is unavailable. */
  }
  for (const [key, value] of Object.entries(process.env))
    if (key.startsWith("RAY_SERVER_") && value) values[key.slice(11)] ??= value;
  return values;
}
