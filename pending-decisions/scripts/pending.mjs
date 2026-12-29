// `node pending.mjs <list.md> [--project <name>] [--open]`: run it every time the list changes.
// A new item opens the page and notifies; without one, only the page and the schedule are updated.
// `--open` opens the page anyway. An empty list removes the notification.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { readList } from './list.mjs';
import { page } from './page.mjs';
import { toast } from './toast.mjs';

const { values, positionals } = parseArgs({
  options: { project: { type: 'string' }, open: { type: 'boolean' } },
  allowPositionals: true,
});
if (positionals.length !== 1) {
  console.error('Usage: node pending.mjs <list.md> [--project <name>] [--open]');
  process.exit(2);
}

const source = resolve(positionals[0]);
const project = values.project ?? basename(process.cwd());
const list = readList(readFileSync(source, 'utf8'));
const id = createHash('sha256').update(source.toLowerCase()).digest('hex').slice(0, 12);
const folder = process.env.PENDING_DECISIONS_HOME ?? join(homedir(), '.pending-decisions');
mkdirSync(folder, { recursive: true });
const file = (extension) => join(folder, `${id}.${extension}`);

function seen() {
  try {
    return JSON.parse(readFileSync(file('json'), 'utf8'));
  } catch {
    return [];
  }
}

const known = seen();
const numbers = list.items.map(({ number }) => number);
const fresh = numbers.some((number) => !known.includes(number));
writeFileSync(file('html'), page(list, project));

function notify() {
  if (process.platform !== 'win32') return 'no lasting notification on this system: the page is the reminder';
  const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', fileURLToPath(new URL('toast.ps1', import.meta.url))];
  args.push('-Tag', id, '-Name', list.language === 'pt' ? 'Esperando você' : 'Waiting on you');
  if (list.items.length) {
    writeFileSync(file('xml'), toast(list, project, pathToFileURL(file('html')).href));
    args.push('-Xml', file('xml'));
    if (!fresh) args.push('-Quiet');
  }
  const { status, stdout, stderr } = spawnSync('powershell.exe', args, { encoding: 'utf8', windowsHide: true });
  if (status !== 0) throw new Error(`The notification failed: ${stderr.trim()}`);
  return stdout.trim();
}

function open(path) {
  const [program, args] =
    process.platform === 'win32' ? ['explorer.exe', [path]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [path]];
  spawn(program, args, { detached: true, stdio: 'ignore' }).unref();
}

const said = notify();
if (values.open || fresh) open(file('html'));
// only now: a failure above leaves the item new, and the next run tries again
writeFileSync(file('json'), JSON.stringify(numbers));
console.log(`${numbers.length} waiting. ${said}\n${file('html')}`);
