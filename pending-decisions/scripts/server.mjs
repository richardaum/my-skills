import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { isSession, readList } from './list.mjs';
import { answerInChat, page, version } from './page.mjs';
import { codeVersion } from './service.mjs';
import { pathToFileURL } from 'node:url';

// The server may have been started from a chat or at login: the send must not depend on which.
const withoutOrca = (env) => Object.fromEntries(Object.entries(env).filter(([name]) => !name.startsWith('ORCA_')));

const SAID = {
  en: {
    gone: 'This item is no longer on the list.',
    sent: 'Sent to the originating chat.',
    repeated: 'This answer was already sent.',
    uncertain: "Couldn't confirm the delivery. Answer in the chat.",
  },
  pt: {
    gone: 'Este item já saiu da lista.',
    sent: 'Enviada ao chat que perguntou.',
    repeated: 'Esta resposta já foi enviada.',
    uncertain: 'Não deu para confirmar o envio. Responda no chat.',
  },
};

/** What was last delivered for an item, or `undefined`. */
function lastDelivery(path) {
  try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return undefined; }
}

/** One answer per item, or it throws. */
function readAnswers(body) {
  const { answers } = JSON.parse(body);
  const valid = ({ number, answer }) => Number.isSafeInteger(number) && typeof answer === 'string' && answer.trim() && answer.length <= 4000;
  if (!Array.isArray(answers) || !answers.length || !answers.every(valid)) throw Error('invalid');
  if (new Set(answers.map(({ number }) => number)).size !== answers.length) throw Error('repeated');
  return answers.map(({ number, answer }) => ({ number, answer: answer.trim() }));
}

/**
 * Sends one message per chat, with all of its answers, and says what happened to each item. Nothing awaits from the
 * reading of the last delivery to the send, so two clicks can't both pass.
 */
function deliver(answers, { items, language }, { statePrefix, cli, execute }) {
  const said = SAID[language];
  const outcome = new Map();
  const settle = (number, ok, message) => outcome.set(number, { number, ok, message });
  const byChat = new Map();
  for (const { number, answer } of answers) {
    const item = items.find((one) => one.number === number);
    if (!item) settle(number, false, said.gone);
    else if (!isSession(item.session)) settle(number, false, answerInChat(language));
    else {
      const path = `${statePrefix}.${number}.delivery.json`;
      const fingerprint = createHash('sha256').update(JSON.stringify(item)).digest('hex');
      const previous = lastDelivery(path);
      // only the same answer to the same question is a repetition: "I don't understand" is followed by another one
      if (previous?.fingerprint === fingerprint && previous.answer === answer) {
        settle(number, false, previous.status === 'sent' ? said.repeated : said.uncertain);
      } else {
        const record = { status: 'uncertain', session: item.session, answer, fingerprint };
        byChat.set(item.session, [...(byChat.get(item.session) ?? []), { number, path, record }]);
      }
    }
  }
  for (const [session, group] of byChat) {
    const save = (extra) => { for (const { path, record } of group) writeFileSync(path, JSON.stringify({ ...record, ...extra }), { mode: 0o600 }); };
    const text = group.map(({ number, record }) => `${number}: ${record.answer}`).join('\n');
    save();
    try {
      execute(cli, ['agent', 'send', session, text, '--environment', 'local', '--json'], { encoding: 'utf8', windowsHide: true, timeout: 30000, env: withoutOrca(process.env) });
      save({ status: 'sent' });
      for (const { number } of group) settle(number, true, said.sent);
    } catch (e) {
      save({ error: String(e.stdout || e.message).slice(0, 1000) });
      for (const { number } of group) settle(number, false, said.uncertain);
    }
  }
  return answers.map(({ number }) => outcome.get(number));
}

/** Open pages by token: each one holds an event stream. */
const watching = new Map();

/** Sends the list's version now and every time it changes, until the page goes away. */
function watch(res, source, token) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
  const pages = watching.get(token) ?? new Set();
  watching.set(token, pages.add(res));
  let sent;
  const tell = () => {
    try {
      const now = version(readList(readFileSync(source, 'utf8')));
      if (now !== sent) res.write(`data: ${(sent = now)}\n\n`);
    } catch { /* The list is being written; the next round reads it. */ }
  };
  tell();
  const timer = setInterval(tell, 1500);
  res.on('close', () => { clearInterval(timer); pages.delete(res); });
}

// Exported handler allows tests to supply in-memory requests and a mock executable.
export function handler({ source, project, token, statePrefix, cli, execute = execFileSync }) {
  return async (req, res) => {
    const respond = (code, data, type = 'application/json') => {
      res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; base-uri 'none'" });
      res.end(type === 'application/json' ? JSON.stringify(data) : data);
    };
    const origin = `http://127.0.0.1:${req.socket.localPort}`;
    if (req.headers.host !== `127.0.0.1:${req.socket.localPort}`) return respond(403, { message: 'Forbidden' });
    if (req.method === 'GET' && req.url === `/${token}`) {
      try { return respond(200, page(readList(readFileSync(source, 'utf8')), project), 'text/html; charset=utf-8'); }
      catch { return respond(500, { message: 'Cannot read the list.' }); }
    }
    if (req.method === 'GET' && req.url === `/${token}/events`) return watch(res, source, token);
    if (req.method === 'GET' && req.url === `/${token}/open`) return respond(200, { open: watching.get(token)?.size ?? 0 });
    if (req.method !== 'POST' || req.url !== `/${token}/answer` || req.headers.origin !== origin || req.headers['x-decision-token'] !== token || req.headers['content-type'] !== 'application/json') return respond(403, { message: 'Forbidden' });
    let body = '';
    try {
      for await (const chunk of req) { body += chunk; if (body.length > 20000) throw Error('large'); }
      const answers = readAnswers(body);
      return respond(200, { results: deliver(answers, readList(readFileSync(source, 'utf8')), { statePrefix, cli, execute }) });
    } catch { return respond(400, { message: 'Invalid request.' }); }
  };
}

export function router(folder, { stop = () => process.exit() } = {}) {
  // read once: this is the code that is running, whatever the files say later
  const running = codeVersion();
  return (req, res) => {
    const global = JSON.parse(readFileSync(join(folder, 'service.json'), 'utf8'));
    if (req.method === 'GET' && req.headers.host === `127.0.0.1:${global.port}` && req.url === `/health/${global.secret}`) { res.writeHead(200); return res.end(`ready ${running}`); }
    if (req.method === 'POST' && req.headers.host === `127.0.0.1:${global.port}` && req.url === `/stop/${global.secret}`) { res.writeHead(200); return res.end('stopping', stop); }
    const token = /^\/([0-9a-f]{64})(?:\/(?:answer|events|open))?$/.exec(req.url)?.[1];
    if (token) for (const name of readdirSync(folder).filter(x => x.endsWith('.route.json'))) {
      try {
        const route = JSON.parse(readFileSync(join(folder, name), 'utf8'));
        if (route.token === token) return handler(route)(req, res);
      } catch { /* Incomplete route cannot be used. */ }
    }
    res.writeHead(404); res.end();
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const folder = process.argv[2];
  const config = JSON.parse(readFileSync(join(folder, 'service.json'), 'utf8'));
  const server = createServer(router(folder));
  server.listen(config.port, '127.0.0.1');
}
