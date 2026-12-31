import { environment } from "@raycast/api";
import { createHash } from "node:crypto";
import { useEffect, useRef, useState } from "react";
import { settings, type Settings } from "./config";
import { sample, type History } from "./checks";
import { savedHistory, sharedHistory } from "./shared";
export function useMonitor() {
  const [data, setData] = useState<{
    s: Settings;
    history: History;
    error?: string;
  }>({ s: {}, history: { recent: [] } });
  const [loading, setLoading] = useState(true);
  const busy = useRef(false);
  async function refresh(force = true) {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    try {
      const s = await settings();
      const key = createHash("sha256")
        .update(JSON.stringify(s, Object.keys(s).sort()))
        .digest("hex");
      const directory = environment.supportPath;
      setData({ s, history: await savedHistory(directory, key) });
      const history = await sharedHistory(directory, key, force, () =>
        sample(s),
      );
      setData({ s, history });
    } catch (error) {
      setData((old) => ({
        ...old,
        error: error instanceof Error ? error.message : String(error),
      }));
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }
  useEffect(() => {
    void refresh(false);
    const timer = setInterval(() => void refresh(false), 60000);
    return () => clearInterval(timer);
  }, []);
  return { ...data, loading, refresh };
}
