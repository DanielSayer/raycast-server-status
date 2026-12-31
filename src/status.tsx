import { Action, ActionPanel, Grid, Icon, Keyboard } from "@raycast/api";
import { tile, type Tile } from "./tile";
import { useMonitor } from "./use-monitor";
import {
  clock,
  disconnected,
  gauges,
  latency,
  outages,
  services,
  startup,
  uptime,
  type Service,
} from "./view";
export default function Status() {
  const { s, history: h, error, refresh, loading } = useMonitor();
  const r = h.recent[0];
  const all = r ? services(s, r) : [];
  const down = all.filter((x) => x.health === "down");
  const rest = all.filter((x) => x.health !== "down");
  const problem = disconnected(s, h);
  const past = outages(s, h);
  const recovered = past.filter((x) => x.to);
  const boot = r?.metrics && startup(s, r);
  // With the host unreachable, show its last reading and say when it was taken.
  const reading = r?.metrics ? r : h.last;
  const metrics = s.HOST ? reading?.metrics : undefined;
  const oldest = h.recent.at(-1);
  const configured = !!s.HOST || all.length > 0;
  const since = (id: string) => {
    const outage = past.find((x) => x.id === id && !x.to);
    // An outage already present in the oldest reading started at an unknown time.
    return outage && outage.from !== oldest?.at
      ? "since " + clock(outage.from)
      : undefined;
  };
  const card = (id: string, content: Tile, url?: string) => (
    <Grid.Item
      key={id}
      id={id}
      content={{ value: tile(content), tooltip: tooltip(content) }}
      keywords={(content.label + " " + content.value).split(/[\s-]+/)}
      actions={actions(url)}
    />
  );
  const actions = (url?: string) => (
    <ActionPanel>
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        onAction={() => refresh()}
        shortcut={Keyboard.Shortcut.Common.Refresh}
      />
      {url?.startsWith("https:") && <Action.OpenInBrowser url={url} />}
    </ActionPanel>
  );
  const service = (x: Service) =>
    card(
      x.id,
      {
        label: x.name,
        value: x.ms != null ? x.ms + " ms" : x.text,
        tone: x.health === "down" ? "critical" : "normal",
        note: x.health === "down" ? since(x.id) : undefined,
        trend: x.health === "ok" ? latency(h, x.id) : undefined,
        stale: x.health === "unknown",
      },
      x.url,
    );
  const title = [
    r && (error ? "Couldn't refresh, last checked " : "Checked ") + clock(r.at),
    oldest && !past.length && "no outages since " + clock(oldest.at),
  ];
  return (
    <Grid
      columns={4}
      aspectRatio="16/9"
      fit={Grid.Fit.Fill}
      isLoading={loading}
      searchBarPlaceholder="Filter checks"
      navigationTitle={title.filter(Boolean).join(" · ") || undefined}
    >
      <Grid.EmptyView
        icon={Icon.HardDrive}
        title={
          loading
            ? "Checking…"
            : error
              ? "Couldn't refresh"
              : configured
                ? "No matching checks"
                : "Set up Server Status"
        }
        description={
          loading
            ? undefined
            : error ||
              (configured
                ? undefined
                : "Set RAY_SERVER_HOST to an SSH alias or RAY_SERVER_READY to an HTTPS health URL in your Windows user environment variables, then refresh.")
        }
        actions={actions()}
      />
      {(problem || down.length > 0) && (
        <Grid.Section title="Needs Attention" {...layout}>
          {problem &&
            card("HOST", {
              label: s.LABEL || "Server",
              value: problem.text,
              tone: "critical",
              note: problem.lastSeen
                ? "last seen " + clock(problem.lastSeen)
                : undefined,
            })}
          {down.map(service)}
        </Grid.Section>
      )}
      <Grid.Section title="Services" {...layout}>
        {rest.map(service)}
      </Grid.Section>
      {reading && metrics && (
        <Grid.Section
          title={s.LABEL || "Server"}
          subtitle={
            r?.metrics
              ? "up " + uptime(metrics.Uptime)
              : "last reading, " + clock(reading.at)
          }
          {...layout}
        >
          {gauges(metrics).map((g) =>
            card(g.id, {
              label: g.title,
              value: g.value,
              tone: g.level,
              fraction: g.fraction,
              stale: !r?.metrics,
            }),
          )}
          {metrics.Fan &&
            card("Fan", {
              label: "Fan",
              value: metrics.Fan,
              stale: !r?.metrics,
            })}
          {boot &&
            card("startup", {
              label: boot.name,
              value: boot.text,
              note: "at startup",
            })}
        </Grid.Section>
      )}
      {recovered.length > 0 && (
        <Grid.Section title="Recovered" {...layout}>
          {recovered.map((x) =>
            card(x.id + x.from, {
              label: x.name,
              value: x.text,
              note: clock(x.from) + " – " + clock(x.to!),
            }),
          )}
        </Grid.Section>
      )}
    </Grid>
  );
}
// Sections do not inherit the grid's layout.
const layout = {
  columns: 4,
  aspectRatio: "16/9",
  fit: Grid.Fit.Fill,
} as const;
const tooltip = (t: Tile) =>
  [t.label, t.value, t.note].filter(Boolean).join(" · ");
