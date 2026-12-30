import {
  Action,
  ActionPanel,
  Detail,
  Icon,
  LaunchProps,
  Keyboard,
} from "@raycast/api";
import { useMonitor } from "./use-monitor";
import { rows, startupDiagnostic } from "./rows";
const time = (at?: number) =>
  at ? new Date(at).toLocaleString() : "No successful check";
export default function Status({
  launchContext,
}: LaunchProps<{ launchContext: { services?: boolean } }>) {
  const { s, history: h, refresh, loading } = useMonitor();
  const r = h.recent[0];
  const host = rows(s, h, false);
  const services = rows(s, h, true);
  const startup = startupDiagnostic(s, h);
  const section = (title: string, items: typeof host) =>
    "## " +
    title +
    "\n\n" +
    items
      .map(
        ([key, value, ok]) =>
          "- " +
          (ok === undefined ? "" : ok ? "🟢 " : "🔴 ") +
          "**" +
          key +
          "** · " +
          value,
      )
      .join("\n");
  const blocks = [
    section("Linux server", host),
    section("Service health", services),
  ];
  if (launchContext?.services) blocks.reverse();
  const text = [
    r && Date.now() - r.at > 90000
      ? "**Cached readings · awaiting refresh**"
      : "",
    ...blocks,
    startup.length ? section("Startup diagnostics", startup) : "",
    !s.HOST
      ? "Set **RAY_SERVER_HOST** to an OpenSSH alias in Windows user environment variables. Refresh to apply."
      : "",
    !s.READY && !s.LIVE && !s.PROCESS
      ? "Set **RAY_SERVER_READY** or **RAY_SERVER_LIVE** to an HTTPS health URL for public monitoring."
      : "",
    r && !r.metrics && s.HOST
      ? "Check your network and try the alias in OpenSSH. Verify the host fingerprint separately. Local service checks require SSH."
      : "",
    !r?.metrics && h.last
      ? section(
          "Last known metrics · stale",
          Object.entries(h.last.metrics!).filter(([key]) =>
            ["CPU", "RAM", "Disk", "Uptime", "Peak", "Fan"].includes(key),
          ) as typeof host,
        )
      : "",
    "## Recent checks\n\n" +
      h.recent
        .map(
          (x) =>
            "- " +
            time(x.at) +
            " · " +
            [
              x.state,
              x.metrics?.CPU && "CPU " + x.metrics.CPU,
              x.ready && "Ready " + x.ready.state,
              x.live && "Live " + x.live.state,
              x.process && "Worker " + x.process.state,
            ]
              .filter(Boolean)
              .join(" · "),
        )
        .join("\n"),
  ]
    .filter(Boolean)
    .join("\n\n");
  return (
    <Detail
      isLoading={loading}
      markdown={text}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label
            title="Checked"
            text={r ? time(r.at) : "Checking…"}
          />
          <Detail.Metadata.Label
            title="Last SSH success"
            text={time(h.last?.at)}
          />
          <Detail.Metadata.Label
            title="Last public success"
            text={time(h.publicAt)}
          />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label
            title="SSH target"
            text={s.HOST ? "Configured" : "Missing"}
          />
          <Detail.Metadata.Label
            title="Sensors"
            text="Highest temperature · first fan"
          />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            onAction={() => refresh()}
            shortcut={Keyboard.Shortcut.Common.Refresh}
          />
        </ActionPanel>
      }
    />
  );
}
