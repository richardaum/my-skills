// The notification. On Windows the click goes through an address of our own, `local-ci:<project>/<round>`: it works even
// hours later, from the notification center, with nothing of ours waiting for it.
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENGINE } from './engine.mjs';
import { home } from './store.mjs';
import { words } from './text.mjs';

const SCRIPT = fileURLToPath(new URL('toast.ps1', import.meta.url));

/** In the tests nothing reaches the screen: what would is written down. Returns whether it was one of them. */
export function simulated(event) {
  const path = process.env.LOCAL_CI_SIMULATE;
  if (path) appendFileSync(path, `${JSON.stringify(event)}\n`);
  return Boolean(path);
}

const escape = (text) => text.replaceAll(/[&<>"']/g, (char) => `&#${char.codePointAt(0)};`).replaceAll(/[^\P{Cc}\n]/gu, ' ');

const powershell = (...args) => {
  const { status, stderr } = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, ...args], { encoding: 'utf8', windowsHide: true, timeout: 30_000 });
  if (status !== 0) throw new Error(stderr?.trim() || 'powershell did not answer');
};

function toast({ title, message, project, round }) {
  const xml = `<toast activationType="protocol" launch="local-ci:${project}/${round}"><visual><binding template="ToastGeneric"><text>${escape(title)}</text><text>${escape(message)}</text></binding></visual></toast>`;
  mkdirSync(home(), { recursive: true });
  const path = join(home(), `${project}.toast.xml`);
  writeFileSync(path, xml);
  // the shell opens it without a console: conhost gives it a hidden one
  const command = `conhost.exe --headless "${process.execPath}" "${ENGINE}" click "%1"`;
  const custom = process.env.LOCAL_CI_HOME ? ` --home "${process.env.LOCAL_CI_HOME}"` : '';
  powershell('-Xml', path, '-Tag', project, '-Name', words.app, '-Command', Buffer.from(command + custom, 'utf8').toString('base64'));
}

export function notify(notice) {
  if (simulated({ type: 'notification', ...notice })) return;
  const { title, message } = notice;
  if (process.platform === 'win32') toast(notice);
  else if (process.platform === 'darwin') spawnSync('osascript', ['-e', 'on run a', '-e', 'display notification (item 2 of a) with title (item 1 of a)', '-e', 'end run', title, message], { stdio: 'ignore' });
  else spawnSync('notify-send', ['--app-name', words.app, title, message], { stdio: 'ignore' });
}

/** Takes the address and the name out of the registry. */
export function unregisterClick() {
  if (process.platform === 'win32' && !process.env.LOCAL_CI_SIMULATE) powershell('-Remove');
}
