import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawn, execFileSync } from 'node:child_process';

export function configuration(folder) {
  const path = join(folder, 'service.json');
  try { writeFileSync(path, JSON.stringify({ port: 37931, secret: randomBytes(32).toString('hex') }), { flag: 'wx', mode: 0o600 }); } catch (e) { if (e.code !== 'EEXIST') throw e; }
  return JSON.parse(readFileSync(path, 'utf8'));
}
export function registerStartup(folder, executable, script, execute = execFileSync) {
  const command = `"${executable}" "${script}" "${folder}"`;
  execute('reg.exe', ['add', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'PendingDecisions', '/t', 'REG_SZ', '/d', command, '/f'], { windowsHide: true });
}
export async function ensureService({ folder, executable, script, platform = process.platform, probe, launch, register = registerStartup }) {
  const settings = configuration(folder);
  if (platform === 'win32') register(folder, executable, script);
  const check = probe ?? (async () => { try { const response = await fetch(`http://127.0.0.1:${settings.port}/health/${settings.secret}`, { signal: AbortSignal.timeout(500) }); return response.ok && await response.text() === 'ready'; } catch { return false; } });
  if (!(await check(settings))) {
    (launch ?? ((exe, args) => { const child = spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: true }); child.unref(); }))(executable, [script, folder]);
    for (let i = 0; i < 50; i++) { if (await check(settings)) return settings; await new Promise(resolve => setTimeout(resolve, 100)); }
    throw Error('Local decision service did not start; port 37931 may be in use.');
  }
  return settings;
}
