import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { openSync, closeSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { readList } from './list.mjs';
import { page, version } from './page.mjs';
import { pathToFileURL } from 'node:url';

// The server may have been started from a chat or at login: the send must not depend on which.
const withoutOrca = (env) => Object.fromEntries(Object.entries(env).filter(([name]) => !name.startsWith('ORCA_')));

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
      for await (const chunk of req) { body += chunk; if (body.length > 8192) throw Error('large'); }
      const { number, answer } = JSON.parse(body);
      if (!Number.isSafeInteger(number) || typeof answer !== 'string' || !answer.trim() || answer.length > 4000) throw Error('invalid');
      const item = readList(readFileSync(source, 'utf8')).items.find(x => x.number === number);
      if (!item || !/^orca_session_id:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.session ?? '')) return respond(400, { message: 'Missing item or originating session.' });
      const path = `${statePrefix}.${number}.delivery.json`;
      const fingerprint = createHash('sha256').update(JSON.stringify(item)).digest('hex');
      let fd;
      try { fd = openSync(path, 'wx', 0o600); } catch (e) {
        if (e.code !== 'EEXIST') throw e;
        try {
          const previous = JSON.parse(readFileSync(path, 'utf8'));
          if (previous.fingerprint !== fingerprint || previous.answer !== answer.trim() || previous.session !== item.session) return respond(409, { message: 'A different answer or item was already submitted; check the chat.' });
          return respond(409, { message: previous.status === 'sent' ? 'Already sent.' : 'Delivery uncertain; check the chat before taking further action.' });
        } catch { return respond(409, { message: 'Delivery uncertain; check the chat before taking further action.' }); }
      }
      const record = { status: 'uncertain', session: item.session, answer: answer.trim(), fingerprint };
      try { writeFileSync(fd, JSON.stringify(record)); } finally { closeSync(fd); }
      try {
        execute(cli, ['agent', 'send', item.session, `${number}: ${answer.trim()}`, '--environment', 'local', '--json'], { encoding: 'utf8', windowsHide: true, timeout: 30000, env: withoutOrca(process.env) });
        writeFileSync(path, JSON.stringify({ ...record, status: 'sent' }));
        return respond(200, { message: 'Sent to the originating chat.' });
      } catch (e) {
        writeFileSync(path, JSON.stringify({ ...record, error: String(e.stdout || e.message).slice(0, 1000) }));
        return respond(502, { message: 'Delivery uncertain; check the chat before taking further action.' });
      }
    } catch { return respond(400, { message: 'Invalid request.' }); }
  };
}

export function router(folder) {
  return (req, res) => {
    const global = JSON.parse(readFileSync(join(folder, 'service.json'), 'utf8'));
    if (req.method === 'GET' && req.headers.host === `127.0.0.1:${global.port}` && req.url === `/health/${global.secret}`) { res.writeHead(200); return res.end('ready'); }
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
