// The page's server: one for every installed project, read-only, for this computer only. It ends after hours without use.
import { appendFileSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { basename, join } from 'node:path';
import { ENGINE } from './engine.mjs';
import { codeVersion, health, readAsked, serverFile } from './open.mjs';
import { document, FILTER_RULES, projectPage, projectsPage, read, roundPage } from './page.mjs';
import { home, projects, readHistory, readJson, readText, runnerBusy, writeJson } from './store.mjs';
import { words } from './text.mjs';

// away from 3010, 3020, 3201 and 37931, used by other tools of this house
const PORT = 37940;
const TRIES = 10;
const IDLE_MS = 3 * 60 * 60 * 1000;
/** A tab that the browser had put to sleep still gets a request this old. */
const ASKED_MS = 10_000;

const HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cache-Control': 'no-cache',
};
const HTML = 'text/html; charset=utf-8';
const TEXT = 'text/plain; charset=utf-8';
const SCRIPT = 'text/javascript; charset=utf-8';

const asset = (name) => readFileSync(new URL(`app/${name}`, import.meta.url), 'utf8');

function stamp(path) {
  const found = statSync(path, { throwIfNoEntry: false });
  return found === undefined ? '' : `${found.mtimeMs}:${found.size}`;
}

/** Changes when there is something to show: the files of the CI, the runner, and the "5 min ago" of each half minute. */
const signature = () =>
  [
    ...projects().flatMap(({ id, dir }) => [id, ...['state.json', 'history.json', 'pending'].map((name) => stamp(join(dir, name))), runnerBusy(dir)]),
    Math.floor(Date.now() / 30_000),
  ].join('|');

/** The open pages. The folders are only looked at while there is one. */
function watchers(version, pollMs) {
  const open = new Set();
  let last = '';
  let timer;
  const event = () => `event: change\ndata: ${version} ${Date.now()}\n\n`;

  function show() {
    const asked = readAsked();
    if (asked === undefined) return;
    for (const watcher of open) {
      if (watcher.asked >= asked.at) continue;
      watcher.asked = asked.at;
      watcher.response.write(`event: go\ndata: ${asked.at} ${asked.path}\n\n`);
    }
  }

  function look() {
    show();
    const mark = signature();
    if (mark === last) return;
    last = mark;
    for (const { response } of open) response.write(event());
  }

  return {
    count: () => open.size,
    stop: () => clearInterval(timer),
    add(response) {
      response.writeHead(200, { ...HEADERS, 'Content-Type': 'text/event-stream' });
      last = signature();
      // whoever arrives, or comes back, asks for the page again: what changed meanwhile shows up
      response.write(`retry: 2000\n\n${event()}`);
      const watcher = { response, asked: Date.now() - ASKED_MS };
      open.add(watcher);
      show();
      timer ??= setInterval(() => {
        try {
          look();
        } catch {
          // a file was being written; the next look reads it
        }
      }, pollMs);
      response.on('close', () => {
        open.delete(watcher);
        if (open.size > 0) return;
        clearInterval(timer);
        timer = undefined;
      });
    },
  };
}

// the path comes from the history, by the number of the round, and only counts inside `logs`
function log({ dir }, number) {
  const entry = readHistory(dir).find((item) => item.number === number);
  return entry && readText(join(dir, 'logs', basename(entry.log)));
}

export function createApp({ version = codeVersion(), pollMs = 1000 } = {}) {
  const live = watchers(version, pollMs);
  let used = Date.now();
  const page = (content) => content && [HTML, document(content, version)];
  const assets = {
    '/app.css': () => ['text/css; charset=utf-8', `${asset('app.css')}\n${FILTER_RULES}\n`],
    '/start.js': () => [SCRIPT, asset('start.js')],
    '/live.js': () => [SCRIPT, asset('live.js')],
    '/morph.js': () => [SCRIPT, asset('morph.js')],
    '/icon.svg': () => ['image/svg+xml', asset('icon.svg')],
    '/health': () => ['application/json', JSON.stringify({ app: 'local-ci', home: home(), version, engine: ENGINE, pid: process.pid })],
    '/': () => page(projectsPage(projects().map(read), Date.now())),
  };

  function route(path) {
    if (Object.hasOwn(assets, path)) return assets[path]();
    const [, id, number, wantsLog] = /^\/([a-z0-9-]+)\/(?:(\d+)(\/log)?)?$/.exec(path) ?? [];
    const project = projects().find((one) => one.id === id);
    if (project === undefined) return undefined;
    if (wantsLog) {
      const text = log(project, Number(number));
      return text === undefined ? undefined : [TEXT, text];
    }
    const data = read(project);
    return page(number === undefined ? projectPage(data, Date.now()) : roundPage(data, Number(number), Date.now()));
  }

  const server = createServer((request, response) => {
    const send = (status, [type, body], extra = {}) => {
      response.writeHead(status, { ...HEADERS, ...extra, 'Content-Type': type, 'Content-Length': Buffer.byteLength(body) });
      response.end(request.method === 'HEAD' ? undefined : body);
    };
    const { host } = request.headers;
    const { localPort } = request.socket;
    // a name from outside pointing to 127.0.0.1 would arrive with another `Host`
    if (host !== `localhost:${localPort}` && host !== `127.0.0.1:${localPort}`) return send(403, [TEXT, 'Forbidden']);
    if (request.method !== 'GET' && request.method !== 'HEAD') return send(405, [TEXT, 'Read only'], { Allow: 'GET, HEAD' });
    const [path] = request.url.split('?');
    if (path !== '/health') used = Date.now();
    try {
      if (path === '/events' && request.method === 'GET') return live.add(response);
      const reply = route(path);
      return reply === undefined ? send(404, [TEXT, words.notFound]) : send(200, reply);
    } catch (error) {
      appendFileSync(join(home(), 'server.log'), `${new Date().toISOString()} ${error.stack}\n`);
      return response.headersSent ? response.destroy() : send(500, [TEXT, error.message]);
    }
  });
  server.on('close', live.stop);
  server.idle = (ms) => {
    if (live.count() > 0 || projects().some(({ dir }) => runnerBusy(dir))) used = Date.now();
    return Date.now() - used > ms;
  };
  return server;
}

const listen = (server, port) =>
  new Promise((resolve) => {
    server.once('error', (error) => resolve(error.code));
    server.listen(port, '127.0.0.1', () => resolve(undefined));
  });

export async function serve() {
  mkdirSync(home(), { recursive: true });
  const first = Number(process.env.LOCAL_CI_PORT || PORT);
  const idle = Number(process.env.LOCAL_CI_IDLE_MS || IDLE_MS);
  for (let port = first; port < first + TRIES; port++) {
    const server = createApp();
    if ((await listen(server, port)) === undefined) {
      writeJson(serverFile(), { port, pid: process.pid });
      const end = () => {
        if (readJson(serverFile())?.pid === process.pid) rmSync(serverFile(), { force: true });
        process.exit();
      };
      setInterval(() => server.idle(idle) && end(), Math.min(60_000, idle));
      return;
    }
    // another one of ours got here first
    if ((await health(port)) !== undefined) return;
  }
  appendFileSync(join(home(), 'server.log'), `${new Date().toISOString()} ports ${first} to ${first + TRIES - 1} are taken\n`);
}
