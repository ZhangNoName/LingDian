import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const port = 43306;
const local = '127.0.0.1';
const sshHost = '81.70.43.189';
const target = 'lighthouse@' + sshHost;
const forward = `${local}:${port}:127.0.0.1:3306`;
const sshOptions = [
  '-NT', '-o', 'BatchMode=yes', '-o', 'ExitOnForwardFailure=yes', '-o', 'ConnectTimeout=8',
  '-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=3', '-L', forward, target,
];

type Listener = { address: string; executable: string; command: string; connectedToLighthouse: boolean };
type Probe = (program: string, args: string[]) => { status: number | null; output: string; missing: boolean; diagnostic: boolean };

const probe: Probe = (program, args) => {
  const result = spawnSync(program, args, { encoding: 'utf8', windowsHide: true, timeout: 8000 });
  return {
    status: result.status, output: result.stdout ?? '',
    missing: (result.error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT',
    diagnostic: !!result.stderr?.trim() || !!result.error,
  };
};

function processCommand(pid: string, run: Probe) {
  if (!/^\d+$/.test(pid)) throw new Error('Cannot identify the process listening on port 43306.');
  const result = run('ps', ['-ww', '-p', pid, '-o', 'args=']);
  if (result.status !== 0) throw new Error('Cannot inspect the listener on port 43306.');
  return result.output.trim();
}

export function inspectPreviewListeners(platform: NodeJS.Platform = process.platform, run: Probe = probe): Listener[] {
  if (platform === 'win32') {
    const script = [
      "$ErrorActionPreference = 'Stop'",
      '$rows = @(Get-NetTCPConnection -State Listen | Where-Object LocalPort -eq 43306 | ForEach-Object {',
      '  $owner = Get-CimInstance Win32_Process -Filter ("ProcessId=" + $_.OwningProcess)',
      `  $peer = Get-NetTCPConnection -OwningProcess $_.OwningProcess -State Established -RemoteAddress '${sshHost}' -ErrorAction SilentlyContinue`,
      '  [pscustomobject]@{ address=$_.LocalAddress; executable=$owner.Name; command=$owner.CommandLine; connectedToLighthouse=[bool]$peer }',
      '})',
      'ConvertTo-Json -InputObject $rows -Compress',
    ].join('\n');
    const result = run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script]);
    if (result.status !== 0) throw new Error('Cannot inspect the Windows listener on port 43306.');
    return JSON.parse(result.output) as Listener[];
  }

  const result = run('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fpcn']);
  if (result.status === 0) {
    const listeners: Listener[] = [];
    let pid = '', executable = '';
    for (const line of result.output.split('\n')) {
      if (line.startsWith('p')) pid = line.slice(1);
      if (line.startsWith('c')) executable = line.slice(1);
      if (line.startsWith('n')) {
        const peer = run('lsof', ['-nP', '-a', '-p', pid, '-iTCP@' + sshHost, '-sTCP:ESTABLISHED', '-Fn']);
        listeners.push({
          address: line.slice(1).replace(/:43306$/, ''), executable, command: processCommand(pid, run),
          connectedToLighthouse: peer.status === 0 && peer.output.includes('->' + sshHost + ':'),
        });
      }
    }
    if (!listeners.length) throw new Error('Cannot identify the listener on port 43306.');
    return listeners;
  }
  if (result.status === 1 && !result.output.trim() && !result.diagnostic) return [];
  if (platform === 'linux' && result.missing) {
    const ss = run('ss', ['-H', '-ltnp', 'sport = :43306']);
    if (ss.status === 0) return ss.output.trim().split('\n').filter(Boolean).map(line => {
      const owner = /users:\(\("([^"]+)",pid=(\d+)/.exec(line);
      const address = line.trim().split(/\s+/)[3]?.replace(/:43306$/, '');
      if (!owner || !address) throw new Error('Cannot identify the Linux listener on port 43306.');
      const peer = run('ss', ['-H', '-tnp', 'dst ' + sshHost]);
      return {
        address, executable: owner[1], command: processCommand(owner[2], run),
        connectedToLighthouse: peer.status === 0 && peer.output.split('\n').some(connection =>
          connection.startsWith('ESTAB ') && connection.includes('pid=' + owner[2] + ',')),
      };
    });
  }
  throw new Error('Cannot inspect port 43306. The local API requires lsof, Linux ss, or Windows PowerShell.');
}

// Only an explicit forward and destination on the actual listening SSH process can identify this tunnel.
function matchesForward(listener: Listener): boolean {
  if (!/^ssh(?:\.exe)?$/i.test(listener.executable) || !listener.command || !listener.connectedToLighthouse) return false;
  const args = (listener.command.match(/"[^"]*"|'[^']*'|[^\s]+/g) ?? []).map(arg => arg.replace(/^["']|["']$/g, ''));
  let matches = false;
  let user: string | undefined;
  for (let i = 1; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith('-')) return matches && (!user || user === 'lighthouse') &&
      (arg === target || (arg === sshHost && user === 'lighthouse'));
    // Options with arguments can follow a bundle of flags, e.g. -NL or -fNTL.
    const argumentIndex = [...arg].findIndex((letter, index) => index > 0 && 'BbcDEeFIiJLlmOoPpQRSWw'.includes(letter));
    if (argumentIndex < 0) continue;
    const option = arg[argumentIndex];
    const value = arg.slice(argumentIndex + 1) || args[++i];
    if (!value) return false;
    if (option === 'l') user = value;
    if (option === 'L') {
      if (value === forward || value === forward.slice(local.length + 1)) matches = true;
      else if (/(?:^|:)43306:/.test(value)) return false;
    }
    if (option === 'o') {
      const [key, setting] = value.split(/[=\s]+/, 2);
      if (key.toLowerCase() === 'hostname' && setting !== sshHost) return false;
      if (key.toLowerCase() === 'user') user = setting;
    }
  }
  return false;
}

async function startForward() {
  const child = spawn('ssh', sshOptions, { detached: true, windowsHide: true, stdio: 'ignore' });
  await new Promise<void>((resolve, reject) => {
    child.once('error', () => reject(new Error('Unable to start OpenSSH for the preview database.')));
    child.once('spawn', resolve);
  });
  child.unref();
  return child;
}

export async function ensurePreviewTunnel(
  inspect = inspectPreviewListeners,
  start: () => Promise<{ exitCode: number | null; kill(): unknown }> = startForward,
  pause: () => Promise<void> = () => delay(250),
): Promise<void> {
  const ready = () => {
    const listeners = inspect();
    if (!listeners.length) return false;
    if (listeners.every(listener => [local, '::1', '[::1]'].includes(listener.address) && matchesForward(listener)) &&
        listeners.some(listener => listener.address === local)) return true;
    throw new Error('Port 43306 is occupied by a different or unverifiable listener. Inspect the process and use an explicit SSH forward: -L ' + forward + ' ' + target);
  };
  if (ready()) return;
  const child = await start();
  try {
    const deadline = Date.now() + 12_000;
    for (let attempt = 0; attempt < 48 && Date.now() < deadline; attempt++) {
      await pause();
      if (ready()) return;
      if (child.exitCode !== null) break;
    }
    throw new Error('Unable to restore the preview database tunnel. Check Lighthouse SSH access and port 43306.');
  } catch (error) {
    if (child.exitCode === null) child.kill();
    throw error;
  }
}
