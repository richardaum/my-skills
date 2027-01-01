// `node pending.mjs <list.md> [--project <name>] [--open]`: run it every time the list changes.
// A new item notifies, and clicking the notification opens the page; without one, only the page and the schedule are updated.
// `--open` opens the page right away. An empty list removes the notification.
// A new item is recorded as asked by the chat that runs this; `--item` does the same for one already listed.
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { claim, readList, sessionWarning } from './list.mjs';
import { notify, openPage, shouldOpenPage } from './runtime.mjs';
import { ensureService } from './service.mjs';

const { values, positionals } = parseArgs({
  options: { project: { type: 'string' }, open: { type: 'boolean' }, item: { type: 'string', multiple: true }, session: { type: 'string' } },
  allowPositionals: true,
});
if (positionals.length !== 1) {
  console.error('Usage: node pending.mjs <list.md> [--project <name>] [--open] [--item <number> ...] [--session <orca_session_id>]');
  process.exit(2);
}

const source = resolve(positionals[0]);
const project = values.project ?? basename(process.cwd());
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
const written = readFileSync(source, 'utf8');
const markdown = claim(written, { known, asked: values.item, session: values.session ?? process.env.ORCA_AGENT_SESSION_ID });
if (markdown !== written) writeFileSync(source, markdown);
const list = readList(markdown);
const numbers = list.items.map(({ number }) => number);
const fresh = numbers.some((number) => !known.includes(number));
const config = file('route.json');
let token;
try { token = JSON.parse(readFileSync(config, 'utf8')).token; } catch (e) { if (e.code !== 'ENOENT') throw e; token = randomBytes(32).toString('hex'); }
writeFileSync(config, JSON.stringify({ source, project, token, statePrefix: file('delivery'), cli: process.env.ORCA_CLI_COMMAND || 'orca' }), { mode: 0o600 });
const settings = await ensureService({ folder, executable: process.execPath, script: fileURLToPath(new URL('server.mjs', import.meta.url)) });
const link = `http://127.0.0.1:${settings.port}/${token}`;

const said = notify({
  id,
  list,
  project,
  link,
  folder,
  fresh,
  script: fileURLToPath(new URL('toast.ps1', import.meta.url)),
});
const pageUrl = `${link}${list.items.length ? `#n${list.items[0].number}` : ''}`;
const shouldOpen = await shouldOpenPage({ link, fresh, asked: values.open });
if (shouldOpen) openPage(pageUrl);
// only now: a failure above leaves the item new, and the next run tries again
writeFileSync(file('json'), JSON.stringify(numbers));
console.log(`${numbers.length} waiting. ${said}${shouldOpen ? ' Page launch requested.' : ' Run with --open to view the page.'}${sessionWarning(list.items)}`);
