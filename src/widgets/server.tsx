import { Color, Widget } from "@raycast/api";
import { CardActions } from "../card-actions";
import { useMonitor } from "../use-monitor";
import { clock, disconnected, gauges, uptime } from "../view";
export default function ServerWidget() {
  const { s, history, error, loading, refresh } = useMonitor();
  const r = history.recent[0];
  const problem = disconnected(s, history);
  const empty = !s.HOST
    ? { title: "No server set up", subtitle: "Set RAY_SERVER_HOST" }
    : problem
      ? {
          title: problem.title,
          subtitle:
            problem.text +
            (problem.lastSeen ? " · last seen " + clock(problem.lastSeen) : ""),
        }
      : { title: "No reading yet", subtitle: error };
  return (
    <Widget.Gauges
      isLoading={loading}
      actions={<CardActions refresh={() => refresh()} />}
    >
      <Widget.EmptyState {...empty} />
      {gauges(r?.metrics).map((g) => (
        <Widget.Gauges.Item
          key={g.id}
          id={g.id}
          title={g.title}
          value={g.value}
          fraction={g.fraction}
          color={
            g.level === "critical"
              ? Color.Red
              : g.level === "high"
                ? Color.Orange
                : undefined
          }
          isStale={!!error}
          tooltip={`Checked ${clock(r.at)} · up ${uptime(r.metrics?.Uptime)}`}
        />
      ))}
    </Widget.Gauges>
  );
}
