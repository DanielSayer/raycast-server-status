import {
  Widget,
  ActionPanel,
  Action,
  Icon,
  Color,
  launchCommand,
  LaunchType,
} from "@raycast/api";
import { useMonitor } from "./use-monitor";
import { rows } from "./rows";
export function Card({ services }: { services: boolean }) {
  const { s, history, loading, refresh } = useMonitor();
  const previous = history.recent[0];
  const stale = previous && Date.now() - previous.at > 90000;
  return (
    <Widget.List
      layout="rows"
      isLoading={loading}
      actions={
        <ActionPanel>
          <Action
            title="Show Server Status"
            icon={Icon.Sidebar}
            onAction={() =>
              launchCommand({
                name: "status",
                type: LaunchType.UserInitiated,
                context: { services },
              })
            }
          />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            onAction={() => refresh()}
          />
        </ActionPanel>
      }
    >
      {(stale
        ? [
            ["Cached", new Date(previous.at).toLocaleTimeString()] as const,
            ...rows(s, history, services),
          ]
        : rows(s, history, services)
      )
        .slice(0, 12)
        .map(([title, value, ok], index) => (
          <Widget.List.Item
            key={index}
            title={title}
            icon={
              stale || ok === undefined
                ? undefined
                : {
                    source: Icon.CircleFilled,
                    tintColor: ok ? Color.Green : Color.Red,
                  }
            }
            accessories={[{ text: value }]}
          />
        ))}
    </Widget.List>
  );
}
