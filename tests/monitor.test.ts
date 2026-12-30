import { test } from "node:test";
import assert from "node:assert/strict";
import { append, check, sample, type History } from "../src/checks";
import { args, parse, command } from "../src/linux";
import { rows } from "../src/rows";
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
