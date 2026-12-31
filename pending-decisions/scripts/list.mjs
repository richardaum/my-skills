// Reads the "waiting on the user" section of the list. A line it doesn't understand is an error: an item must never
// disappear without anyone noticing.
const SECTION = /^##\s+(waiting on|esperando)/i;
const EMPTY = /^(nothing|nada)\.?$/i;
const ITEM = /^- \*\*(\d+)\.\*\*\s+(.+)$/;
const OPTION = /^([A-Z]):\s+(.+)$/;
const FIELDS = [
  ['session', /^(?:session|sessão):\s+(orca_session_id:[0-9a-f-]+)$/i],
  ['by', /^(?:by|até|prazo):\s+(.+)$/i],
  ['where', /^(?:where|onde):\s+(.+)$/i],
  ['otherwise', /^(?:without an answer|sem resposta):\s+(.+)$/i],
];

/** Wrapped lines go back to the bullet they belong to. */
function bullets(lines) {
  const joined = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    const continues = joined.length && /^\s/.test(line) && !/^\s*- /.test(line);
    if (continues) joined[joined.length - 1] += ` ${line.trim()}`;
    else joined.push(line);
  }
  return joined;
}

function detail(item, text) {
  const option = OPTION.exec(text);
  if (option) return void item.options.push({ key: option[1], text: option[2] });
  for (const [name, pattern] of FIELDS) {
    const found = pattern.exec(text);
    if (found) return void (item[name] = found[1]);
  }
  throw new Error(`Item ${item.number}: can't read "- ${text}". Use "A: ...", "By:", "Where:" or "Without an answer:".`);
}

export function readList(markdown) {
  const lines = markdown.replaceAll('\r', '').split('\n');
  const start = lines.findIndex((line) => SECTION.test(line));
  if (start < 0) throw new Error('No "## Waiting on the user" section in the list.');
  const after = lines.slice(start + 1);
  const end = after.findIndex((line) => /^##?\s/.test(line));
  const items = [];
  for (const line of bullets(end < 0 ? after : after.slice(0, end))) {
    const head = ITEM.exec(line);
    if (head) items.push({ number: Number(head[1]), title: head[2], options: [] });
    else if (/^\s+- /.test(line) && items.length) detail(items.at(-1), line.trim().slice(2));
    else if (!EMPTY.test(line.trim())) throw new Error(`Can't read "${line.trim()}". Start an item with "- **7.** ".`);
  }
  const twice = items.find((item, i) => items.findIndex(({ number }) => number === item.number) !== i);
  if (twice) throw new Error(`Number ${twice.number} is used twice.`);
  // the ones with a deadline first
  items.sort((a, b) => Number(b.by !== undefined) - Number(a.by !== undefined));
  return { items, language: /esperando/i.test(lines[start]) ? 'pt' : 'en' };
}

const SESSION = /^orca_session_id:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isSession = (text) => SESSION.test(text ?? '');

/** Writes the chat below the question, which may take more than one line. */
function recordSession(markdown, number, session) {
  const newline = markdown.includes('\r\n') ? '\r\n' : '\n';
  const lines = markdown.split(newline);
  const section = lines.findIndex((line) => SECTION.test(line));
  const head = lines.findIndex((line, i) => i > section && Number(ITEM.exec(line)?.[1]) === number);
  let end = head + 1;
  while (/^\s+\S/.test(lines[end] ?? '') && !/^\s*- /.test(lines[end])) end += 1;
  return lines.toSpliced(end, 0, `  - Session: ${session}`).join(newline);
}

/**
 * Records the chat that gets the answers: on every new item without one, and on the items `asked` by number. Without a
 * runtime session, new items stay as they are and the page says to answer in the chat.
 */
export function claim(markdown, { known = [], asked = [], session }) {
  const owner = session && !session.startsWith('orca_session_id:') ? `orca_session_id:${session}` : session;
  if (asked.length && !isSession(owner)) throw new Error('A valid originating Orca session is required for --item.');
  const { items } = readList(markdown);
  for (const n of asked) {
    const item = items.find(({ number }) => String(number) === n);
    if (!item) throw new Error(`Item ${n} is not pending.`);
    if (item.session && item.session !== owner) throw new Error(`Item ${n} belongs to another session.`);
  }
  if (!isSession(owner)) return markdown;
  return items
    .filter(({ number, session: taken }) => !taken && (!known.includes(number) || asked.includes(String(number))))
    .reduce((text, { number }) => recordSession(text, number, owner), markdown);
}

/** An answer goes back to the chat on its item; without one the page has no form for it. */
export function sessionWarning(items) {
  const numbers = items.filter((item) => !item.session).map(({ number }) => number);
  if (!numbers.length) return '';
  return ` No originating chat for item ${numbers.join(', ')}: the page can't send that answer. Register with --item.`;
}
