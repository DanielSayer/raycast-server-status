import { Cache, environment } from "@raycast/api";
import { sharedHistory } from "./shared";
import { createHash } from "node:crypto";
import { useEffect, useRef, useState } from "react";
import { settings, type Settings } from "./config";
import { sample, type History } from "./checks";
const cache = new Cache();
export function useMonitor() {
  const [data, setData] = useState<{ s: Settings; history: History }>({
    s: {},
    history: { recent: [] },
  });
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
      const raw = cache.get(key);
      const previous: History = raw ? JSON.parse(raw) : { recent: [] };
      const history = await sharedHistory(
        environment.supportPath,
        key,
        force,
        () => sample(s),
        previous,
      );
      setData({ s, history });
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
