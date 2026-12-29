import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { toast } from './toast.mjs';

/** Ask the platform to show or remove this list's Windows notification. */
export function notify({
  id,
  list,
  project,
  link,
  folder,
  script,
  fresh = true,
  platform = process.platform,
  write = writeFileSync,
  run = spawnSync,
}) {
  if (platform !== 'win32') return 'no lasting notification on this system: the page is the reminder';
  const args = [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    script,
    '-Tag',
    id,
    '-Name',
    list.language === 'pt' ? 'Esperando você' : 'Waiting on you',
  ];
  if (list.items.length) {
    const xmlPath = join(folder, `${id}.xml`);
    const result = toast(list, project, `${link}#n${list.items[0].number}`);
    write(xmlPath, result);
    args.push('-Xml', xmlPath);
    if (!fresh) args.push('-Quiet');
  }
  const { status, stdout, stderr } = run('powershell.exe', args, { encoding: 'utf8', windowsHide: true });
  if (status !== 0) throw new Error(`The notification failed: ${stderr.trim()}`);
  return stdout.trim();
}

/** A new item opens the page unless one is already open, which updates itself. Asking for it always opens. */
export async function shouldOpenPage({ link, fresh, asked = false, fetcher = fetch }) {
  if (asked) return true;
  if (!fresh) return false;
  try {
    const response = await fetcher(`${link}/open`, { signal: AbortSignal.timeout(1000) });
    return !(response.ok && (await response.json()).open > 0);
  } catch {
    return true;
  }
}

/** Request the system's default browser to open the local page. */
export function openPage(url, { platform = process.platform, launch = spawn } = {}) {
  const [program, args] =
    platform === 'win32' ? ['explorer.exe', [url]] : [platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  launch(program, args, { detached: true, stdio: 'ignore', windowsHide: platform === 'win32' }).unref();
}
