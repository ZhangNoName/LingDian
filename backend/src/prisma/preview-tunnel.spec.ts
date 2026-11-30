import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { ensurePreviewTunnel, inspectPreviewListeners } from './preview-tunnel';

const target = 'lighthouse@81.70.43.189';
const mapping = '127.0.0.1:43306:127.0.0.1:3306';
const command = `ssh -fNT -o BatchMode=yes -o ExitOnForwardFailure=yes -L ${mapping} ${target}`;
const listener = { address: '127.0.0.1', executable: 'ssh', command, connectedToLighthouse: true };
const neverStart = async () => assert.fail('must preserve the existing listener');
const result = (output: string, status = 0) => ({ output, status, missing: false, diagnostic: false });

test('reuses verified Darwin, Linux and Windows listeners without opening a connection', async () => {
  const darwin = inspectPreviewListeners('darwin', (program, args) => {
    if (program === 'lsof') return args.includes('-sTCP:LISTEN')
      ? result('p42\ncssh\nf4\nn127.0.0.1:43306\n')
      : result('p42\nf3\nn10.0.0.1:48278->81.70.43.189:22\n');
    assert.deepEqual([program, ...args], ['ps', '-ww', '-p', '42', '-o', 'args=']);
    return result(command);
  });
  const linux = inspectPreviewListeners('linux', (program, args) => {
    if (program === 'lsof') return { ...result('', 1), missing: true, diagnostic: true };
    if (program === 'ss') return args.includes('-ltnp')
      ? result('LISTEN 0 128 127.0.0.1:43306 0.0.0.0:* users:(("ssh",pid=42,fd=4))')
      : result('ESTAB 0 0 10.0.0.1:48378 81.70.43.189:22 users:(("ssh",pid=42,fd=3))');
    assert.equal(program, 'ps');
    return result(`/usr/bin/ssh -fNTL${mapping} ${target}`);
  });
  const windows = inspectPreviewListeners('win32', program => {
    assert.equal(program, 'powershell.exe');
    return result(JSON.stringify([{ ...listener, executable: 'ssh.exe', command: `"C:\\Program Files\\OpenSSH\\ssh.exe" -NL ${mapping} ${target}` }]));
  });
  for (const listeners of [darwin, linux, windows]) await ensurePreviewTunnel(() => listeners, neverStart);
});

test('rejects foreign, ambiguous and wildcard listeners without launching or stopping any process', async () => {
  for (const other of [
    { ...listener, executable: 'mysqld' },
    { ...listener, connectedToLighthouse: false },
    { ...listener, address: '*' },
    { ...listener, command: command.replace(target, 'someone@81.70.43.189') },
    { ...listener, command: command.replace(target, 'some-server ' + target) },
    { ...listener, command: command.replace(mapping, '127.0.0.1:43306:other-db:3306') },
    { ...listener, command: command.replace(target, '-o HostName=other-server ' + target) },
  ]) {
    await assert.rejects(ensurePreviewTunnel(() => [other], neverStart), /different or unverifiable/);
  }
  assert.throws(() => inspectPreviewListeners('darwin', () => ({ ...result('', 1), diagnostic: true })), /Cannot inspect/);
});

test('restores only an empty port, waits for a verified forward and cleans up its own failed attempt', async () => {
  const child = { exitCode: null, kills: 0, kill() { this.kills++; } };
  let attempts = 0, probes = 0;
  const start = async () => { attempts++; return child; };
  await ensurePreviewTunnel(() => ++probes < 3 ? [] : [listener], start, async () => {});
  assert.equal(attempts, 1);
  assert.equal(child.kills, 0);
  probes = 0;
  await assert.rejects(ensurePreviewTunnel(() => ++probes === 1 ? [] : [{ ...listener, executable: 'mysqld' }], start, async () => {}), /occupied/);
  assert.equal(child.kills, 1);
});

test('local Nest launch always sets development mode for its watcher and its API children', () => {
  const launcher = readFileSync(resolve(__dirname, '../../scripts/start-development.cjs'), 'utf8');
  for (const inherited of ['production', 'test']) {
    const process = { env: { NODE_ENV: inherited }, argv: ['node', 'launcher', '--debug'] };
    let launched = false;
    runInNewContext(launcher, { process, require(path: string) {
      assert.equal(path, '@nestjs/cli/bin/nest.js');
      assert.equal(process.env.NODE_ENV, 'development');
      assert.deepEqual(process.argv.slice(2), ['start', '--watch', '--debug']);
      launched = true;
    } });
    assert.ok(launched);
  }
});
