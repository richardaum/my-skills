// `node pending.mjs <list.md> [--project <name>] [--open]`: run it every time the list changes.
// A new item opens the page and notifies; without one, only the page and the schedule are updated.
// `--open` opens the page anyway. An empty list removes the notification.
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { readList } from './list.mjs';
import { toast } from './toast.mjs';

const { values, positionals } = parseArgs({
  options: { project: { type: 'string' }, open: { type: 'boolean' }, item: { type: 'string', multiple: true }, session: { type: 'string' } },
  allowPositionals: true,
});
if (positionals.length !== 1) {
  console.error('Usage: node pending.mjs <list.md> [--project <name>] [--open]');
  process.exit(2);
}

const source = resolve(positionals[0]);
const project = values.project ?? basename(process.cwd());
let markdown = readFileSync(source, 'utf8');
const session = values.session ?? process.env.ORCA_AGENT_SESSION_ID;
if (values.item?.length) {
  const canonical = session?.startsWith('orca_session_id:') ? session : `orca_session_id:${session ?? ''}`;
  if (!/^orca_session_id:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(canonical)) throw new Error('A valid originating Orca session is required for --item.');
  const parsed = readList(markdown);
  for (const n of values.item) {
    if (!/^\d+$/.test(n)) throw new Error('Invalid item number.');
    const item = parsed.items.find(x => x.number === Number(n));
    if (!item) throw new Error(`Item ${n} is not pending.`);
    if (item.session && item.session !== canonical) throw new Error(`Item ${n} belongs to another session.`);
    if (!item.session) {
      const section = /^##\s+(?:waiting on|esperando)[^\r\n]*\r?\n/im.exec(markdown);
      if (!section) throw new Error('Missing waiting section.');
      const start = section.index + section[0].length;
      const rest = markdown.slice(start);
      const marker = new RegExp(`(^- \\*\\*${n}\\.\\*\\*[^\\r\\n]*)(\\r?\\n|$)`, 'm');
      const match = marker.exec(rest);
      if (!match) throw new Error(`Cannot locate item ${n}.`);
      const newline = match[2] || '\n';
      markdown = markdown.slice(0, start) + rest.slice(0, match.index) + match[1] + newline + `  - Session: ${canonical}` + newline + rest.slice(match.index + match[0].length);
    }
  }
  writeFileSync(source, markdown);
}
const list = readList(markdown);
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
const token = randomBytes(32).toString('hex');
const ready = file(`${token}.ready`);
const config = file(`${token}.server.json`);
writeFileSync(config, JSON.stringify({ source, project, token, ready, statePrefix: file('delivery'), cli: process.env.ORCA_CLI_COMMAND || 'orca' }), { mode: 0o600 });
const server = spawn(process.execPath, [fileURLToPath(new URL('server.mjs', import.meta.url)), config], { detached: true, stdio: 'ignore', windowsHide: true });
server.unref();
for (let i = 0; i < 100 && !existsSync(ready); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
if (!existsSync(ready)) throw new Error('The local decision server did not start.');
const link = `http://127.0.0.1:${readFileSync(ready, 'utf8')}/${token}`;

function notify() {
  if (process.platform !== 'win32') return 'no lasting notification on this system: the page is the reminder';
  const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', fileURLToPath(new URL('toast.ps1', import.meta.url))];
  args.push('-Tag', id, '-Name', list.language === 'pt' ? 'Esperando você' : 'Waiting on you');
  if (list.items.length) {
    writeFileSync(file('xml'), toast(list, project, `${link}#n${list.items[0].number}`));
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
if (values.open || fresh) open(`${link}${list.items.length ? `#n${list.items[0].number}` : ''}`);
// only now: a failure above leaves the item new, and the next run tries again
writeFileSync(file('json'), JSON.stringify(numbers));
console.log(`${numbers.length} waiting. ${said}\n${link}`);
