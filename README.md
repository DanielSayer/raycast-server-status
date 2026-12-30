# Server Status for Raycast on Windows

Two native Root Search widgets and a detail command. **Linux Server** shows SSH reachability, CPU, memory, root disk use, uptime and available sensors. **Service Health** shows optional HTTPS, container, systemd and tunnel checks. Either widget works on its own.

## Start with one SSH alias

1. Install Raycast for Windows (tested with 2.18.1), Node.js 22 or newer, and Windows OpenSSH Client. Use a Linux account that can read /proc and run a POSIX shell with awk and df.
2. Verify your host fingerprint independently and confirm that `ssh -o BatchMode=yes -o StrictHostKeyChecking=yes example-host uptime` succeeds. Replace the example alias with yours. Keep keys in OpenSSH or your agent.
3. In PowerShell, set a persistent user variable. No administrator access is needed.

```powershell
[Environment]::SetEnvironmentVariable("RAY_SERVER_HOST", "example-host", "User")
```

4. In the checkout, run `npm ci` and `npm run dev`. Keep the watcher running until Raycast registers the extension. Open **Show Server Status** to check the result.
5. Open **Manage Widgets** in Raycast. Add **Linux Server** and optionally **Service Health**. Choose half width each to show six rows per card. Return to empty Root Search. Click a card to open details, or choose **Refresh** in its actions. In details use Ctrl+R.

## Local configuration

Use the same PowerShell call for each optional value. Use plain strings. Refresh after changes. The extension queries Windows user environment variables first, then falls back to the environment inherited by Raycast. Restart Raycast after deleting a variable if its inherited value persists. Never store passwords, key contents, bearer tokens or signed URLs here.

| Variable                                              | Meaning                                                                                                                                      |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| RAY_SERVER_HOST                                       | OpenSSH alias or hostname. Omit for public checks only.                                                                                      |
| RAY_SERVER_USER, RAY_SERVER_PORT, RAY_SERVER_IDENTITY | Optional SSH login, port and absolute key file path. Prefer an OpenSSH alias.                                                                |
| RAY_SERVER_LABEL, RAY_SERVER_SERVICE                  | Short display names for the server and first public check.                                                                                   |
| RAY_SERVER_READY, RAY_SERVER_LIVE                     | Independent HTTPS URLs, e.g. https://example.org/ready and https://example.org/live.                                                         |
| RAY_SERVER_PROCESS                                    | Optional worker heartbeat HTTPS URL. With this set, the worker and web endpoints supersede the corresponding Docker checks where configured. |
| RAY_SERVER_STARTUP_UNIT                               | A one-shot unit from RAY_SERVER_UNITS to show separately in startup diagnostics. The live checks determine current health.                   |
| RAY_SERVER_WEB, RAY_SERVER_WORKER                     | Docker container names. Only use existing permissions.                                                                                       |
| RAY_SERVER_UNITS                                      | Up to eight comma-separated systemd units without spaces, e.g. example.service,example.timer.                                                |
| RAY_SERVER_TUNNEL                                     | On-host HTTP readiness endpoint, e.g. http://localhost:9000/ready. Requires curl.                                                            |

## Reading the cards

- SSH runs non-interactively with strict host checking, a four-second connection timeout and an 8.5-second overall limit. An SSH failure leaves local checks unknown. A timeout alone cannot establish that the machine is down.
- CPU is sampled over 400 ms. RAM uses MemAvailable. Sensors show the highest readable temperature and first readable fan speed. A dash means unavailable. Docker **running** without a health check does not establish readiness. Tunnel readiness requires HTTP 200.
- Public GETs run alongside SSH, time out after 4.5 seconds and accept only 2xx responses. Latency measures time to headers. Redirects are not followed and response bodies are ignored.
- Raycast schedules hidden cards every five minutes. Visible cards check every minute. Automatic loads reuse readings for 45 seconds. Simultaneous launches share a probe. HTTP 429 is shown as rate limited. Raycast may show the previous card while loading or asleep. Details show timestamps, the last successful SSH reading and up to 12 recent checks per configuration in Raycast's local extension support directory.
- No server agent, sudo, telemetry or configuration file is required. Use trusted targets only. The extension runs read-only shell commands using your SSH account. Review your OpenSSH configuration and existing access before use.

## Development

Run `npm test`, `npm run lint`, `npx tsc` and `npm run build`. The distribution build goes to dist. This is a local extension. The generic author is not a Raycast Store account, so the separate `ray lint` Store author lookup fails.

See [Windows widgets](https://www.raycast.com/changelog/windows/2-16), [layouts and actions](https://developers.raycast.com/api-reference/widget) and [widget lifecycle](https://developers.raycast.com/widgets/lifecycle).
