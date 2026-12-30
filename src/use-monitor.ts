import { Cache } from "@raycast/api";
import { createHash } from "node:crypto";
import { useEffect, useRef, useState } from "react";
import { settings, type Settings } from "./config";
import { append, sample, type History } from "./checks";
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
      let history: History = raw ? JSON.parse(raw) : { recent: [] };
      setData({ s, history });
      if (force || Date.now() - (history.recent[0]?.at ?? 0) > 45000) {
        const reading = await sample(s);
        const current = cache.get(key);
        if (current) history = JSON.parse(current);
        if (!force && reading.at - (history.recent[0]?.at ?? 0) < 10000)
          history.recent.shift();
        history = append(history, reading);
        cache.set(key, JSON.stringify(history));
        setData({ s, history });
      }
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
