import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawn, execFileSync } from 'node:child_process';

/** The code on disk. A server started before a change keeps answering with the old one, so it has to be replaced. */
export function codeVersion() {
  const hash = createHash('sha256');
  for (const name of ['list', 'page', 'server', 'service']) hash.update(readFileSync(new URL(`${name}.mjs`, import.meta.url)));
  return hash.digest('hex').slice(0, 16);
}

/** `true`: running this code. `'stale'`: running another one. `false`: not running. */
async function probeService({ port, secret }) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/health/${secret}`, { signal: AbortSignal.timeout(500) });
    if (!response.ok) return false;
    return (await response.text()) === `ready ${codeVersion()}` || 'stale';
  } catch {
    return false;
  }
}

const stopService = ({ port, secret }) =>
  fetch(`http://127.0.0.1:${port}/stop/${secret}`, { method: 'POST', signal: AbortSignal.timeout(2000) }).catch(() => {});

export function configuration(folder) {
  const path = join(folder, 'service.json');
  try { writeFileSync(path, JSON.stringify({ port: 37931, secret: randomBytes(32).toString('hex') }), { flag: 'wx', mode: 0o600 }); } catch (e) { if (e.code !== 'EEXIST') throw e; }
  return JSON.parse(readFileSync(path, 'utf8'));
}
export function registerStartup(folder, executable, script, execute = execFileSync) {
  const command = `"${executable}" "${script}" "${folder}"`;
  execute('reg.exe', ['add', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'PendingDecisions', '/t', 'REG_SZ', '/d', command, '/f'], { windowsHide: true });
}
export async function ensureService({ folder, executable, script, platform = process.platform, probe = probeService, stop = stopService, launch, register = registerStartup }) {
  const settings = configuration(folder);
  if (platform === 'win32') register(folder, executable, script);
  const waitFor = async (wanted) => {
    for (let i = 0; i < 50; i++) {
      if ((await probe(settings)) === wanted) return true;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return false;
  };
  const state = await probe(settings);
  if (state === 'stale') {
    await stop(settings);
    if (!(await waitFor(false))) throw Error('An older local decision service is still running; end its process and run again.');
  }
  if (state !== true) {
    (launch ?? ((exe, args) => { const child = spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: true }); child.unref(); }))(executable, [script, folder]);
    if (await waitFor(true)) return settings;
    throw Error('Local decision service did not start; port 37931 may be in use.');
  }
  return settings;
}
