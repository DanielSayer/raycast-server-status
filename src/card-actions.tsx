import {
  Action,
  ActionPanel,
  Icon,
  LaunchType,
  launchCommand,
} from "@raycast/api";
export function CardActions({ refresh }: { refresh: () => void }) {
  return (
    <ActionPanel>
      <Action
        title="Show Server Status"
        icon={Icon.Sidebar}
        onAction={() =>
          launchCommand({ name: "status", type: LaunchType.UserInitiated })
        }
      />
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
    </ActionPanel>
  );
}
