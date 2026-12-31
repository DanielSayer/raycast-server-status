import { Color, Icon, Widget } from "@raycast/api";
import { CardActions } from "../card-actions";
import { useMonitor } from "../use-monitor";
import { clock, exceptions, services } from "../view";
const icons = {
  down: { source: Icon.ExclamationMark, tintColor: Color.Red },
  unknown: { source: Icon.QuestionMarkCircle, tintColor: Color.SecondaryText },
  ok: { source: Icon.CheckCircle, tintColor: Color.SecondaryText },
};
export default function ServicesWidget() {
  const { s, history, error, loading, refresh } = useMonitor();
  const r = history.recent[0];
  const count = services(s, r).length;
  const empty = !count
    ? { title: "No services set up", subtitle: "Set RAY_SERVER_READY" }
    : !r
      ? { title: "No reading yet", subtitle: error }
      : {
          // Raycast dims an empty state's title and makes its subtitle bold.
          title: `${count} ${count === 1 ? "check" : "checks"} passed at ${clock(r.at)}`,
          subtitle: "All systems operational",
        };
  return (
    <Widget.List
      layout="rows"
      isLoading={loading}
      actions={<CardActions refresh={() => refresh()} />}
    >
      <Widget.EmptyState {...empty} />
      {(r ? exceptions(s, history) : []).slice(0, 12).map((line) => (
        <Widget.List.Item
          key={line.id}
          id={line.id}
          title={line.title}
          icon={icons[line.health]}
          accessories={line.text ? [{ text: line.text }] : undefined}
        />
      ))}
    </Widget.List>
  );
}
