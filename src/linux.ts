import { run, type Settings } from "./config";
import { join } from "node:path";
import { homedir } from "node:os";
export type Metrics = Record<string, string>;
const script = String.raw`
export LC_ALL=C
cpu(){ awk '/^cpu / {print $2+$3+$4+$5+$6+$7+$8+$9,$5+$6;exit}' /proc/stat; }
set -- $(cpu)
sleep 0.4
set -- "$@" $(cpu)
awk -v a="$1" -v b="$2" -v c="$3" -v d="$4" 'BEGIN{if(c>a) printf "CPU=%.0f%%\n",100*(1-(d-b)/(c-a))}'
awk '/^MemTotal:/{t=$2} /^MemAvailable:/{a=$2;ok=1} END{if(t&&ok)printf "RAM=%.0f%%\n",100*(1-a/t)}' /proc/meminfo
df -P / | awk 'NR==2{print "Disk="$5}'
awk '{printf "Uptime=%dd %dh %dm\n",$1/86400,$1%86400/3600,$1%3600/60}' /proc/uptime
for f in /sys/class/hwmon/hwmon*/temp*_input /sys/class/thermal/thermal_zone*/temp; do
 [ -r "$f" ] && cat "$f"
done | awk '$1>0&&$1<150000&&$1>m{m=$1} END{if(m)printf "Peak=%.0f°C\n",m/1000}'
for f in /sys/class/hwmon/hwmon*/fan*_input; do
 if [ -r "$f" ]; then awk '/^[0-9]+$/{print "Fan="$1" rpm"}' "$f"; break; fi
done
`;
export function command(s: Settings) {
  const lines = [script];
  for (const key of ["WEB", "WORKER"] as const) {
    const name = s[key];
    if (!name) continue;
    if (s.PROCESS && (key === "WORKER" || s.LIVE)) continue;
    if (!/^[\w][\w.-]*$/.test(name)) throw Error("config");
    lines.push(
      `printf '\n${key}='; timeout 2 docker inspect --type container -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' ${name} 2>/dev/null || echo unknown`,
    );
  }
  const units = s.UNITS?.split(",") ?? [];
  if (units.length > 8) throw Error("config");
  for (const unit of units) {
    if (!/^[\w][\w.@-]*$/.test(unit)) throw Error("config");
    lines.push(
      `printf '\nUnit:${unit}='; timeout 1 systemctl is-active ${unit} 2>/dev/null`,
    );
  }
  if (s.TUNNEL) {
    if (!/^http:\/\/(localhost|127\.0\.0\.1):\d{1,5}\/[\w./-]*$/.test(s.TUNNEL))
      throw Error("config");
    lines.push(
      `printf '\nTunnel='; curl -s -o /dev/null --max-time 2 -w '%{http_code}' --noproxy '*' '${s.TUNNEL}'`,
    );
  }
  return lines.join("\n") + "\necho; echo END";
}
export function args(s: Settings) {
  if (
    !s.HOST ||
    !/^([\w.]+@)?[\w][\w.:-]*$/.test(s.HOST) ||
    (s.USER && !/^[\w.-]+$/.test(s.USER)) ||
    (s.PORT && (!/^\d+$/.test(s.PORT) || +s.PORT < 1 || +s.PORT > 65535))
  )
    throw Error("config");
  return [
    "-n",
    "-T",
    "-o",
    "BatchMode=yes",
    "-o",
    "StrictHostKeyChecking=yes",
    "-o",
    "ConnectTimeout=4",
    "-o",
    "ClearAllForwardings=yes",
    "-o",
    "UpdateHostKeys=no",
    ...(s.USER ? ["-l", s.USER] : []),
    ...(s.PORT ? ["-p", s.PORT] : []),
    ...(s.IDENTITY ? ["-i", s.IDENTITY] : []),
    s.HOST,
    command(s),
  ];
}
export function parse(raw: string): Metrics {
  if (!raw.trimEnd().endsWith("\nEND")) throw Error("incomplete");
  const metrics: Metrics = {};
  for (const line of raw.split(/\r?\n/)) {
    const pair = line.match(
      /^(CPU|RAM|Disk|Uptime|Peak|Fan|WEB|WORKER|Tunnel|Unit:[\w.@-]+)=([\w %°.-]{1,40})$/,
    );
    if (pair) metrics[pair[1]] = pair[2];
  }
  if (!metrics.Uptime) throw Error("incomplete");
  return metrics;
}
export async function linux(s: Settings) {
  if (!s.HOST) return { state: "Set RAY_SERVER_HOST" };
  try {
    // Restore Windows paths omitted by Raycast. OpenSSH can otherwise exit 255 before connecting.
    const root =
      process.env.SystemRoot ||
      process.env.SYSTEMROOT ||
      process.env.windir ||
      "C:\\Windows";
    const ssh = join(root, "System32", "OpenSSH", "ssh.exe");
    const home = homedir();
    const env = {
      ...process.env,
      SystemRoot: root,
      WINDIR: root,
      USERPROFILE: home,
      ProgramData: process.env.ProgramData || join(root, "..", "ProgramData"),
      LOCALAPPDATA: process.env.LOCALAPPDATA || join(home, "AppData", "Local"),
    };
    const { stdout } = await run(ssh, args(s), {
      env,
      windowsHide: true,
      timeout: 8500,
      maxBuffer: 32768,
    });
    return { state: "Online", metrics: parse(stdout) };
  } catch (error) {
    // Avoid matching the echoed command and its arguments in execFile errors.
    const failure = error as Error & {
      stderr?: string;
      killed?: boolean;
      code?: string | number;
    };
    const reason = failure.stderr || failure.message;
    return {
      state: failure.killed
        ? "SSH timeout"
        : reason === "config"
          ? "Invalid configuration"
          : /incomplete/.test(reason)
            ? "Incomplete reading"
            : /host key|identification has changed/i.test(reason)
              ? "Verify host key"
              : /permission denied/i.test(reason)
                ? "SSH denied"
                : failure.code === "ENOENT"
                  ? "Install OpenSSH"
                  : /resolve hostname/i.test(reason)
                    ? "Unknown host"
                    : /refused/i.test(reason)
                      ? "SSH refused"
                      : /unreachable|no route/i.test(reason)
                        ? "No route"
                        : /timed out/i.test(reason)
                          ? "SSH timeout"
                          : "SSH unavailable" +
                            (failure.code ? " (" + failure.code + ")" : ""),
    };
  }
}
