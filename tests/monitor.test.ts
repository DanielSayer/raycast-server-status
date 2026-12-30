import { test } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sharedHistory } from "../src/shared";
import assert from "node:assert/strict";
import { append, check, sample, type History } from "../src/checks";
import { args, parse, command } from "../src/linux";
import { rows, startupDiagnostic } from "../src/rows";
test("two cards and details share a single cold refresh", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "widget-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  let calls = 0;
  const read = () =>
    sharedHistory(
      directory,
      "demo",
      false,
      async () => {
        calls++;
        return {
          at: Date.now(),
          state: "Online",
          ready: { state: "429", ok: false },
        };
      },
      { recent: [] },
    );
  const histories = await Promise.all([read(), read(), read()]);
  assert.equal(calls, 1);
  for (const h of histories)
    assert.deepEqual(rows({}, h, true)[0], [
      "Ready",
      "Rate limited",
      undefined,
    ]);
});

test("live endpoints take priority over container access and retain startup evidence", () => {
  const s = {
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
  assert.deepEqual(rows(s, h, true), [
    ["Ready", "200", true],
    ["Web", "200", true],
    ["Worker", "200", true],
    ["watch.timer", "failed", false],
  ]);
  assert.match(startupDiagnostic(s, h)[0][1], /currently ready/);
  const failure = append(h, {
    ...reading,
    at: 2,
    process: { state: "503", ok: false },
  });
  assert.equal(failure.publicAt, 1);
  assert.deepEqual(rows(s, failure, true)[2], ["Worker", "503", false]);
  assert.equal(startupDiagnostic(s, failure)[0][1], "failed");
  const offline = append(h, {
    ...reading,
    at: 3,
    metrics: undefined,
    state: "SSH timeout",
  });
  assert.equal(startupDiagnostic(s, offline)[0][1], "unknown");
  assert.equal(rows(s, offline, true)[2][2], true);
});
test("alias alone needs no Docker, systemd or HTTP", () => {
  const s = { HOST: "example-host" };
  assert.doesNotMatch(command(s), /docker|systemctl|curl/);
  assert.ok(args(s).includes("BatchMode=yes"));
  assert.ok(args(s).includes("StrictHostKeyChecking=yes"));
  const metrics = parse("CPU=0%\nRAM=54%\nDisk=23%\nUptime=1d 3h 2m\nEND\n");
  const result = rows(
    s,
    { recent: [{ metrics, state: "Online", at: 1 }] },
    false,
  );
  assert.equal(result[1][1], "0%");
  assert.equal(result[5][1], "—");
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
  assert.deepEqual(rows(s, h, true), [
    ["Worker", "running", undefined],
    ["Tunnel", "503", false],
    ["jobs.timer", "active", true],
  ]);
  assert.equal(rows(s, h, false)[5][1], "43°C · 0 rpm");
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
  assert.equal(h.last?.at, 1);
  assert.equal(h.publicAt, 21);
  assert.equal(h.recent.length, 12);
  assert.equal(rows({}, h, false).length, 2);
  assert.equal(rows({}, h, true)[0][2], true);
});
