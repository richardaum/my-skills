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

/** An answer goes back to the chat on its item; without one the page can only refuse it. */
export function sessionWarning(items) {
  const numbers = items.filter((item) => !item.session).map(({ number }) => number);
  if (!numbers.length) return '';
  return ` No originating chat for item ${numbers.join(', ')}: the page can't send that answer. Register with --item.`;
}
