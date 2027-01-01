// The page's server as seen from outside: starting it, stopping it, and showing the page in the tab that is already open.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { ENGINE, release } from './engine.mjs';
import { simulated } from './notify.mjs';
import { home, readJson, writeJson } from './store.mjs';
import { words } from './text.mjs';

export const serverFile = () => join(home(), 'server.json');
const askedFile = () => join(home(), 'asked.json');

/** The code on disk: a server started before an update keeps answering with the old one, and has to be replaced. */
export function codeVersion() {
  const hash = createHash('sha256');
  const folder = dirname(ENGINE);
  for (const name of readdirSync(folder, { recursive: true }).sort()) {
    if (/\.(mjs|js|css|svg)$/.test(name)) hash.update(readFileSync(join(folder, name)));
  }
  return hash.digest('hex').slice(0, 12);
}

/** What the server on that port says of itself, if it is one of ours and of this machine's home. */
export async function health(port) {
  try {
    const reply = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(1500) });
    const found = await reply.json();
    return found.app === 'local-ci' && found.home === home() ? found : undefined;
  } catch {
    return undefined;
  }
}

async function running() {
  const { port } = readJson(serverFile()) ?? {};
  const found = port === undefined ? undefined : await health(port);
  return found && { ...found, port };
}

export const address = async () => {
  const found = await running();
  return found && `http://localhost:${found.port}`;
};

/** Waits for the server unless told otherwise. Another copy of the skill keeps its own server: they don't fight over it. */
export async function ensureServer({ wait = true } = {}) {
  const found = await running();
  if (found !== undefined) {
    const outdated = found.engine === ENGINE ? found.version !== codeVersion() : !existsSync(found.engine);
    if (!outdated) return found.port;
    await stopServer(found);
  }
  release('serve');
  for (let i = 0; wait && i < 100; i++) {
    await sleep(100);
    const now = await running();
    if (now !== undefined) return now.port;
  }
  if (wait) throw new Error(`the page did not start: see ${join(home(), 'server.log')}`);
  return undefined;
}

export async function stopServer(found) {
  const target = found ?? (await running());
  if (target === undefined) return;
  try {
    process.kill(target.pid);
  } catch {
    // it had just ended
  }
  for (let i = 0; i < 50 && (await health(target.port)) !== undefined; i++) await sleep(50);
  rmSync(serverFile(), { force: true });
}

/** The page that the open tab should go to, and when that was asked. Only an address of ours counts. */
export function readAsked() {
  try {
    const { path, at } = readJson(askedFile());
    return typeof at === 'number' && /^\/([a-z0-9-]+\/(\d+)?)?$/.test(path) ? { path, at } : undefined;
  } catch {
    return undefined;
  }
}
export const ask = (path) => writeJson(askedFile(), { path, at: Date.now() });

/** Brings the tab to the front; `false` when there is none. A page can't do it, and Windows can. */
function focusTab() {
  if (process.platform !== 'win32') return false;
  const script = fileURLToPath(new URL('focus-tab.ps1', import.meta.url));
  const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Title', words.app];
  return spawnSync('powershell.exe', args, { windowsHide: true, timeout: 15_000 }).status === 0;
}

function browse(url) {
  const options = { detached: true, stdio: 'ignore', windowsHide: true };
  // `start` is the one that keeps the whole address
  if (process.platform === 'win32') spawn('cmd.exe', ['/d', '/s', '/c', `"start "" "${url}""`], { ...options, windowsVerbatimArguments: true }).unref();
  else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], options).unref();
}

/** `path` is `/`, `/<project>/` or `/<project>/<round>`. */
export async function openPage(path) {
  const port = await ensureServer();
  const url = `http://localhost:${port}${path}`;
  if (simulated({ type: 'open', path })) return url;
  if (focusTab()) ask(path);
  else browse(url);
  return url;
}
