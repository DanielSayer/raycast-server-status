import { test } from "node:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sharedHistory } from "../src/shared";
import assert from "node:assert/strict";
import { append, check, sample, type History } from "../src/checks";
import { svg } from "../src/tile";
import { args, parse, command } from "../src/linux";
import {
  disconnected,
  exceptions,
  gauges,
  latency,
  outages,
  services,
  startup,
  uptime,
} from "../src/view";
const brief = (s: Parameters<typeof services>[0], h: History) =>
  services(s, h.recent[0]).map((x) => [x.name, x.text, x.health]);
test("two cards and details share a single cold refresh", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "widget-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  let calls = 0;
  const read = () =>
    sharedHistory(directory, "demo", false, async () => {
      calls++;
      return {
        at: Date.now(),
        state: "Online",
        ready: { state: "429", ok: false },
      };
    });
  const histories = await Promise.all([read(), read(), read()]);
  assert.equal(calls, 1);
  for (const h of histories)
    assert.deepEqual(brief({ READY: "https://example.org" }, h), [
      ["Website", "Rate limited", "unknown"],
    ]);
});

test("live endpoints take priority over container access and retain startup evidence", () => {
  const s = {
    READY: "https://example.org/ready",
    PROCESS: "https://example.org/worker",
    LIVE: "https://example.org/live",
    WEB: "web",
    WORKER: "jobs",
    UNITS: "boot,watch.timer",
    STARTUP_UNIT: "boot",
  };
  assert.doesNotMatch(command(s), /docker inspect/);
  const ok = { state: "200", ok: true };
  const reading = {
    at: 1,
    state: "Online",
    metrics: { "Unit:boot": "failed", "Unit:watch.timer": "failed" },
    ready: ok,
    live: ok,
    process: ok,
  };
  const h = append({ recent: [] }, reading);
  assert.deepEqual(brief(s, h), [
    ["Website", "Up", "ok"],
    ["Web server", "Up", "ok"],
    ["Worker", "Up", "ok"],
    ["watch timer", "Failed", "down"],
  ]);
  assert.match(startup(s, h.recent[0])!.text, /up now/);
  const failure = append(h, {
    ...reading,
    at: 2,
    process: { state: "503", ok: false },
  });
  assert.deepEqual(brief(s, failure)[2], ["Worker", "HTTP 503", "down"]);
  assert.equal(startup(s, failure.recent[0])!.text, "Failed");
  const offline = append(h, {
    ...reading,
    at: 3,
    metrics: undefined,
    state: "SSH timeout",
  });
  assert.equal(startup(s, offline.recent[0])!.text, "Not checked");
  assert.equal(brief(s, offline)[2][2], "ok");
});
test("alias alone needs no Docker, systemd or HTTP", () => {
  const s = { HOST: "example-host" };
  assert.doesNotMatch(command(s), /docker|systemctl|curl/);
  assert.ok(args(s).includes("BatchMode=yes"));
  assert.ok(args(s).includes("StrictHostKeyChecking=yes"));
  const metrics = parse("CPU=0%\nRAM=54%\nDisk=23%\nUptime=1d 3h 2m\nEND\n");
  assert.deepEqual(
    gauges(metrics).map((g) => [g.title, g.value, g.fraction]),
    [
      ["Memory", "54%", 0.54],
      ["Disk", "23%", 0.23],
      ["CPU", "0%", 0],
    ],
  );
});
test("second configuration exposes only selected integrations", () => {
  const s = {
    HOST: "lab",
    PORT: "2222",
    USER: "monitor",
    WORKER: "jobs",
    UNITS: "jobs.timer",
    TUNNEL: "http://localhost:9000/status",
  };
  assert.ok(args(s).includes("2222"));
  const metrics = parse(
    "Uptime=5d\nPeak=43°C\nFan=0 rpm\nWORKER=running\nTunnel=503\nUnit:jobs.timer=active\nEND",
  );
  const h = { recent: [{ metrics, state: "Online", at: 1 }] };
  assert.deepEqual(brief(s, h), [
    ["Worker container", "Running, no health check", "ok"],
    ["Tunnel", "HTTP 503", "down"],
    ["jobs timer", "Scheduled", "ok"],
  ]);
  assert.equal(gauges(metrics)[0].value, "43°C");
});
test("reject options, shell syntax, nonlocal tunnels and partial results", () => {
  for (const s of [
    { HOST: "-V" },
    { WEB: "a;id" },
    { UNITS: "$(id)" },
    { PORT: "0" },
    { TUNNEL: "http://example.org/" },
  ])
    assert.throws(() => args({ HOST: "demo", ...s }));
  assert.throws(() => parse("Uptime=3d"));
});
test("no config produces onboarding without network access", async () => {
  assert.equal((await sample({})).state, "Set RAY_SERVER_HOST");
});
test("health checks report HTTP errors, redirects and timeouts", async () => {
  for (const status of [200, 204, 302, 503]) {
    const result = await check("https://example.org", async (_, options) => {
      assert.equal(options?.redirect, "manual");
      return new Response(null, { status });
    });
    assert.equal(result?.ok, status < 300);
  }
  assert.equal((await check("http://example.org"))?.state, "Invalid URL");
  assert.equal(
    (
      await check("https://example.org", async () => {
        throw Error("TimeoutError");
      })
    )?.state,
    "Timeout",
  );
});
test("public success survives SSH failure without showing stale CPU as current", () => {
  let h: History = append(
    { recent: [] },
    { at: 1, state: "Online", metrics: { CPU: "8%", Uptime: "1d" } },
  );
  for (let i = 2; i < 22; i++)
    h = append(h, {
      at: i,
      state: "SSH timeout",
      ready: { state: "200", ok: true, ms: 42 },
    });
  const s = { HOST: "lab", LABEL: "Lab", READY: "https://example.org" };
  assert.equal(h.last?.at, 1);
  assert.equal(h.recent.length, 21);
  assert.deepEqual(gauges(h.recent[0].metrics), []);
  assert.deepEqual(disconnected(s, h), {
    title: "Can't connect to Lab",
    text: "SSH timeout",
    lastSeen: 1,
  });
  assert.deepEqual(exceptions(s, h), []);
});
test("services card lists exceptions and never counts unchecked as passed", () => {
  const s = {
    HOST: "lab",
    READY: "https://example.org",
    PROCESS: "https://example.org/worker",
    UNITS: "a,b.timer",
  };
  const ok = { state: "200", ok: true, ms: 40 };
  const metrics = {
    Uptime: "1d",
    "Unit:a": "active",
    "Unit:b.timer": "active",
  };
  const up = { at: 1, state: "Online", metrics, ready: ok, process: ok };
  const titles = (r: typeof up | object) =>
    exceptions(s, { recent: [{ ...up, ...r }] }).map((x) => [x.title, x.text]);
  assert.deepEqual(titles({}), []);
  assert.deepEqual(titles({ process: { state: "503", ok: false } }), [
    ["Worker", "HTTP 503"],
    ["3 others up", ""],
  ]);
  assert.deepEqual(titles({ metrics: undefined, state: "SSH timeout" }), [
    ["2 not checked", "SSH timeout"],
    ["2 others up", ""],
  ]);
  assert.deepEqual(titles({ ready: { state: "429", ok: false } }), [
    ["Website", "Rate limited"],
    ["3 others up", ""],
  ]);
});
test("outages span consecutive failures and stay open across unknown readings", () => {
  const s = { READY: "https://example.org" };
  let h: History = { recent: [] };
  for (const [at, state] of [
    [1, "200"],
    [2, "503"],
    [3, "429"],
    [4, "503"],
    [5, "200"],
    [6, "Timeout"],
  ] as const)
    h = append(h, { at, state: "", ready: { state, ok: state === "200" } });
  assert.deepEqual(
    outages(s, h).map(({ text, from, to }) => [text, from, to]),
    [
      ["Timeout", 6, undefined],
      ["HTTP 503", 2, 5],
    ],
  );
});
test("gauges warn at their thresholds and uptime drops empty units", () => {
  const level = (m: Record<string, string>) => gauges(m)[0].level;
  assert.equal(level({ Disk: "79%" }), "normal");
  assert.equal(level({ Disk: "80%" }), "high");
  assert.equal(level({ RAM: "95%" }), "critical");
  assert.equal(uptime("0d 4h 49m"), "4h 49m");
  assert.equal(uptime("0d 0h 3m"), "3m");
  assert.equal(uptime("12d 4h 9m"), "12d 4h");
});
test("cards escape text, clamp pies and flag problems", () => {
  const image = svg({ label: "a<b&c", value: "120%", fraction: 1.2 }, "dark");
  assert.match(image, /a&#60;b&#38;c/);
  assert.match(image, /dasharray="157\.1 157\.1"/);
  assert.doesNotMatch(image, /#ff6b6b/);
  assert.match(
    svg({ label: "x", value: "HTTP 503", tone: "critical" }, "dark"),
    /#ff6b6b/,
  );
  // One reading is not a trend.
  assert.doesNotMatch(
    svg({ label: "x", value: "1 ms", trend: [1] }, "dark"),
    /polyline/,
  );
});
test("latency runs oldest first and skips failures", () => {
  const h: History = {
    recent: [
      { at: 3, state: "", ready: { state: "200", ok: true, ms: 30 } },
      { at: 2, state: "", ready: { state: "503", ok: false, ms: 20 } },
      { at: 1, state: "", ready: { state: "200", ok: true, ms: 10 } },
    ],
  };
  assert.deepEqual(latency(h, "READY"), [10, 30]);
  assert.deepEqual(latency(h, "TUNNEL"), []);
});
test("an abandoned lock is taken over, a slow probe's lock is not", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "widget-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  let calls = 0;
  const probe = (ms: number) => async () => {
    calls++;
    await new Promise((done) => setTimeout(done, ms));
    return { at: Date.now(), state: "Online" };
  };
  await writeFile(join(directory, "killed.json.lock"), "");
  const started = Date.now();
  await sharedHistory(directory, "killed", false, probe(0));
  assert.ok(Date.now() - started < 5000);
  assert.equal(calls, 1);
  // Longer than the abandonment limit, as when SSH is timing out.
  const slow = () => sharedHistory(directory, "slow", false, probe(4000));
  await Promise.all([slow(), slow()]);
  assert.equal(calls, 2);
});
