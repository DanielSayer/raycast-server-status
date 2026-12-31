import {
  mkdir,
  readFile,
  rename,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { append, type History, type Reading } from "./checks";

/** The saved readings, shown while a new probe runs. */
export async function savedHistory(
  directory: string,
  key: string,
): Promise<History> {
  try {
    return JSON.parse(await readFile(join(directory, key + ".json"), "utf8"));
  } catch {
    /* First reading or interrupted local storage. */
    return { recent: [] };
  }
}

// Raycast can launch both cards and the command in separate processes.
export async function sharedHistory(
  directory: string,
  key: string,
  force: boolean,
  probe: () => Promise<Reading>,
): Promise<History> {
  await mkdir(directory, { recursive: true });
  const file = join(directory, key + ".json");
  const lock = file + ".lock";
  const started = Date.now();
  for (;;) {
    try {
      await writeFile(lock, "", { flag: "wx" });
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const info = await stat(lock).catch(() => undefined);
      if (info && Date.now() - info.mtimeMs > 15000)
        await unlink(lock).catch(() => {});
      if (Date.now() - started > 11000)
        throw Error("Timed out waiting for a server reading");
      await delay(150);
    }
  }
  try {
    const history = await savedHistory(directory, key);
    const at = history.recent[0]?.at ?? 0;
    if (at >= started || (!force && Date.now() - at < 45000)) return history;
    const next = append(history, await probe());
    await writeFile(file + ".tmp", JSON.stringify(next));
    await rename(file + ".tmp", file);
    return next;
  } finally {
    await unlink(lock).catch(() => {});
  }
}
