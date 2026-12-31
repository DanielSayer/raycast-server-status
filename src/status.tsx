import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { useMonitor } from "./use-monitor";
import {
  clock,
  disconnected,
  gauges,
  outages,
  services,
  startup,
  uptime,
  type Service,
} from "./view";
const kinds = {
  http: Icon.Globe,
  container: Icon.Box,
  tunnel: Icon.Link,
  unit: Icon.Cog,
};
const metricIcons: Record<string, Icon> = {
  CPU: Icon.ComputerChip,
  RAM: Icon.MemoryChip,
  Disk: Icon.HardDrive,
  Peak: Icon.Temperature,
};
const levels = {
  normal: undefined,
  high: Color.Orange,
  critical: Color.Red,
};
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
  const since = (id: string) => {
    const outage = past.find((x) => x.id === id && !x.to);
    // An outage already present in the oldest reading started at an unknown time.
    return outage && outage.from !== oldest?.at
      ? "since " + clock(outage.from)
      : undefined;
  };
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
  const service = (x: Service) => (
    <List.Item
      key={x.id}
      title={x.name}
      subtitle={x.health === "down" ? since(x.id) : undefined}
      icon={{
        source: kinds[x.kind],
        tintColor: x.health === "down" ? Color.Red : Color.SecondaryText,
      }}
      accessories={[
        x.health === "down"
          ? { text: { value: x.text, color: Color.Red } }
          : { text: x.ms != null ? x.ms + " ms" : x.text },
      ]}
      actions={actions(x.url)}
    />
  );
  return (
    <List
      isLoading={loading}
      searchBarPlaceholder="Filter checks"
      navigationTitle={
        r
          ? (error ? "Couldn't refresh, last checked " : "Checked ") +
            clock(r.at)
          : undefined
      }
    >
      <List.EmptyView
        icon={Icon.HardDrive}
        title={
          loading
            ? "Checking…"
            : error
              ? "Couldn't refresh"
              : s.HOST || all.length
                ? "No matching checks"
                : "Set up Server Status"
        }
        description={
          loading
            ? undefined
            : error ||
              (s.HOST || all.length
                ? undefined
                : "Set RAY_SERVER_HOST to an SSH alias or RAY_SERVER_READY to an HTTPS health URL in your Windows user environment variables, then refresh.")
        }
        actions={actions()}
      />
      {(problem || down.length > 0) && (
        <List.Section title="Needs Attention">
          {problem && (
            <List.Item
              title={problem.title}
              subtitle={
                problem.lastSeen
                  ? "last seen " + clock(problem.lastSeen)
                  : undefined
              }
              icon={{ source: Icon.HardDrive, tintColor: Color.Red }}
              accessories={[
                { text: { value: problem.text, color: Color.Red } },
              ]}
              actions={actions()}
            />
          )}
          {down.map(service)}
        </List.Section>
      )}
      <List.Section title="Services">{rest.map(service)}</List.Section>
      {reading && metrics && (
        <List.Section
          title={s.LABEL || "Server"}
          subtitle={
            r?.metrics
              ? "up " + uptime(metrics.Uptime)
              : "last reading, " + clock(reading.at)
          }
        >
          {gauges(metrics).map((g) => (
            <List.Item
              key={g.id}
              title={g.title}
              icon={{
                source: metricIcons[g.id],
                tintColor: levels[g.level] ?? Color.SecondaryText,
              }}
              accessories={[
                { text: { value: g.value, color: levels[g.level] } },
              ]}
              actions={actions()}
            />
          ))}
          {metrics.Fan && (
            <List.Item
              title="Fan"
              icon={{ source: Icon.Wind, tintColor: Color.SecondaryText }}
              accessories={[{ text: metrics.Fan }]}
              actions={actions()}
            />
          )}
          {boot && (
            <List.Item
              title={boot.name}
              subtitle="startup"
              icon={{ source: Icon.Power, tintColor: Color.SecondaryText }}
              accessories={[{ text: boot.text }]}
              actions={actions()}
            />
          )}
        </List.Section>
      )}
      {oldest && (
        <List.Section title="Outages" subtitle={"since " + clock(oldest.at)}>
          {recovered.length ? (
            recovered.map((x) => (
              <List.Item
                key={x.id + x.from}
                title={x.name}
                subtitle={x.text}
                icon={{ source: Icon.Clock, tintColor: Color.SecondaryText }}
                accessories={[{ text: clock(x.from) + " – " + clock(x.to!) }]}
                actions={actions()}
              />
            ))
          ) : (
            <List.Item
              title={past.length ? "No earlier outages" : "None recorded"}
              icon={{ source: Icon.Clock, tintColor: Color.SecondaryText }}
              actions={actions()}
            />
          )}
        </List.Section>
      )}
    </List>
  );
}
