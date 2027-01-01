import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { createServer } from 'node:http';
import { handler, router } from '../scripts/server.mjs';
import { claim, readList, sessionWarning } from '../scripts/list.mjs';
import { page } from '../scripts/page.mjs';
import { codeVersion } from '../scripts/service.mjs';
import { notify, openPage, shouldOpenPage } from '../scripts/runtime.mjs';
import { toast } from '../scripts/toast.mjs';

const session = 'orca_session_id:11111111-1111-4111-8111-111111111111';
const second = 'orca_session_id:22222222-2222-4222-8222-222222222222';
const markdown = `## Waiting on the user\n- **1.** First?\n  - Session: ${session}\n  - A: Yes\n- **2.** Second?\n  - Session: ${second}\n  - B: No\n- **3.** Unknown?\n  - A: Yes\n`;
async function call(handle, { method = 'POST', url = '/secret/answer', body = { number: 1, answer: 'A' }, answers, headers = {} } = {}) {
  const req = Readable.from([JSON.stringify({ answers: answers ?? [body] })]); req.method = method; req.url = url; req.socket = { localPort: 1234 };
  req.headers = { host: '127.0.0.1:1234', origin: 'http://127.0.0.1:1234', 'x-decision-token': 'secret', 'content-type': 'application/json', ...headers };
  let status, data; const res = { writeHead(code) { status = code; }, end(value) { data = value; } };
  await handle(req, res);
  return { status, data, results: method === 'POST' && status === 200 ? JSON.parse(data).results : undefined };
}
const outcomes = ({ results }) => results.map(({ number, ok }) => [number, ok]);
test('page, authenticated submissions, per-item routing and durable duplicate handling', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'decisions-')); try {
    const source = join(dir, 'list.md'); writeFileSync(source, markdown);
    const calls = [];
    const handle = handler({ source, project: 'Project', token: 'secret', statePrefix: join(dir, 'state'), cli: 'mock-orca', execute: (...args) => { calls.push(args); return '{}'; } });
    const html = await call(handle, { method: 'GET', url: '/secret' });
    assert.equal(html.status, 200); assert.match(html.data, /First\?/); assert.match(html.data, /Send answers/);
    assert.equal((await call(handle, { headers: { origin: 'http://attacker' } })).status, 403);
    assert.equal((await call(handle, { headers: { 'x-decision-token': 'wrong' } })).status, 403);
    assert.deepEqual(outcomes(await call(handle, { body: { number: 3, answer: 'A' } })), [[3, false]]);
    assert.deepEqual(outcomes(await call(handle)), [[1, true]]);
    assert.deepEqual(outcomes(await call(handle)), [[1, false]]);
    assert.deepEqual(outcomes(await call(handle, { body: { number: 2, answer: 'B' } })), [[2, true]]);
    assert.equal(calls.length, 2); assert.equal(calls[0][0], 'mock-orca'); assert.deepEqual(calls[0][1].slice(0, 4), ['agent', 'send', session, '1: A']); assert.equal(calls[1][1][2], second);
    const xml = toast(readList(markdown), 'Project', 'http://127.0.0.1:1234/secret#n1');
    assert.match(xml, /scenario="reminder"/); assert.match(xml, /secret#n1/); assert.match(xml, /arguments="snooze"/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('ambiguous failure is persisted and never resent', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'decisions-')); try {
    const source = join(dir, 'list.md'); writeFileSync(source, markdown); let calls = 0;
    const config = { source, project: 'Project', token: 'secret', statePrefix: join(dir, 'state'), cli: 'mock-orca', execute: () => { calls++; throw Error('lost reply'); } };
    assert.deepEqual(outcomes(await call(handler(config))), [[1, false]]);
    const retry = await call(handler(config)); assert.deepEqual(outcomes(retry), [[1, false]]); assert.match(retry.data, /confirm the delivery/); assert.equal(calls, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('service startup registration and restart reuse stable address without duplicate launches', async () => {
  const { ensureService, registerStartup } = await import('../scripts/service.mjs');
  const { readFileSync } = await import('node:fs');
  const dir = mkdtempSync(join(tmpdir(), 'decisions-')); try {
    const calls = []; let running = false;
    const opts = { folder: dir, executable: 'node.exe', script: 'server.mjs', platform: 'win32', register: (...args) => registerStartup(...args, (...call) => calls.push(call)), probe: async () => running, launch: () => { calls.push('launch'); running = true; } };
    const first = await ensureService(opts);
    await ensureService(opts);
    assert.equal(calls.filter(x => x === 'launch').length, 1);
    assert.equal(calls[0][0], 'reg.exe'); assert.ok(calls[0][1].includes('PendingDecisions'));
    running = false;
    const restarted = await ensureService(opts);
    assert.deepEqual(restarted, first); assert.equal(calls.filter(x => x === 'launch').length, 2);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'service.json'), 'utf8')), first);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('stable notification route resolves after service restart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'decisions-')); try {
    const token = 'a'.repeat(64); const source = join(dir, 'list.md');
    writeFileSync(source, markdown);
    writeFileSync(join(dir, 'service.json'), JSON.stringify({ port: 1234, secret: 's' }));
    writeFileSync(join(dir, 'list.route.json'), JSON.stringify({ source, token, project: 'P', statePrefix: join(dir, 'state'), cli: 'mock' }));
    const first = await call(router(dir), { method: 'GET', url: `/${token}` });
    const restarted = await call(router(dir), { method: 'GET', url: `/${token}` });
    assert.equal(first.status, 200); assert.equal(restarted.status, 200); assert.match(restarted.data, /First\?/);
    assert.match(toast(readList(markdown), 'P', `http://127.0.0.1:1234/${token}#n1`), new RegExp(`${token}#n1`));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('loopback service serves the page and rejects cross-origin submissions', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'decisions-'));
  const token = 'b'.repeat(64);
  const source = join(dir, 'list.md');
  writeFileSync(source, markdown);
  writeFileSync(join(dir, 'service.json'), JSON.stringify({ port: 1234, secret: 's' }));
  writeFileSync(join(dir, 'list.route.json'), JSON.stringify({ source, token, project: 'P', statePrefix: join(dir, 'state'), cli: 'mock' }));
  const server = createServer(router(dir));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const pageResponse = await fetch(`${origin}/${token}`);
  assert.equal(pageResponse.status, 200);
  assert.match(await pageResponse.text(), /First\?/);
  const answerResponse = await fetch(`${origin}/${token}/answer`, {
    method: 'POST',
    headers: { origin: 'http://attacker', 'x-decision-token': token, 'content-type': 'application/json' },
    body: JSON.stringify({ number: 1, answer: 'A' }),
  });
  assert.equal(answerResponse.status, 403);
});

test('a new fake pending item sends and opens the same local item URL', () => {
  const dir = mkdtempSync(join(tmpdir(), 'decisions-'));
  try {
    const list = readList(markdown);
    const id = 'fake-list';
    const script = join(dir, 'toast.ps1');
    const link = 'http://127.0.0.1:37931/' + 'c'.repeat(64);
    const pageUrl = `${link}#n1`;
    let call;
    assert.equal(
      notify({
        id,
        list,
        project: 'Project',
        link,
        folder: dir,
        script,
        platform: 'win32',
        run: (...args) => {
          call = args;
          return { status: 0, stdout: 'notifications: Enabled', stderr: '' };
        },
      }),
      'notifications: Enabled',
    );
    assert.equal(call[0], 'powershell.exe');
    const args = call[1];
    assert.equal(args[args.indexOf('-Tag') + 1], id);
    assert.equal(args[args.indexOf('-Xml') + 1], join(dir, `${id}.xml`));
    const xml = readFileSync(join(dir, `${id}.xml`), 'utf8');
    assert.ok(xml.includes(`launch="${pageUrl}"`));
    assert.ok(xml.includes(`arguments="${pageUrl}"`));

    let opened;
    openPage(pageUrl, {
      platform: 'win32',
      launch: (program, launchedArgs, options) => {
        opened = { program, args: launchedArgs, options };
        return { unref() {} };
      },
    });
    assert.deepEqual(opened, {
      program: 'explorer.exe',
      args: [pageUrl],
      options: { detached: true, stdio: 'ignore', windowsHide: true },
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('an item without an originating chat is reported, since its answer cannot be sent', () => {
  assert.equal(sessionWarning([{ number: 7, session: 'orca_session_id:x' }]), '');
  assert.equal(
    sessionWarning([{ number: 8 }, { number: 9 }]),
    " No originating chat for item 8, 9: the page can't send that answer. Register with --item.",
  );
});

// Orca refuses ORCA_ENVIRONMENT=local: "local" is only a value of --environment. A server started from a chat also
// carries that chat's variables, which one started at login doesn't have.
test('sends to the local Orca by option, without inherited Orca variables, and records why a send failed', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'decisions-'));
  process.env.ORCA_AGENT_SESSION_ID ??= 'inherited';
  try {
    const source = join(dir, 'list.md');
    writeFileSync(source, markdown);
    let sent;
    const handle = handler({
      source,
      project: 'Project',
      token: 'secret',
      statePrefix: join(dir, 'state'),
      cli: 'mock-orca',
      execute: (...args) => {
        sent = args;
        throw Object.assign(new Error('Command failed'), { stdout: '{"ok":false,"error":{"message":"Unknown environment: local"}}' });
      },
    });
    assert.deepEqual(outcomes(await call(handle)), [[1, false]]);
    const [, args, options] = sent;
    assert.deepEqual(args.slice(-3), ['--environment', 'local', '--json']);
    assert.deepEqual(Object.keys(options.env).filter((name) => name.startsWith('ORCA_')), []);
    const record = JSON.parse(readFileSync(join(dir, 'state.1.delivery.json'), 'utf8'));
    assert.equal(record.status, 'uncertain');
    assert.match(record.error, /Unknown environment: local/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the server knows which lists have an open page and tells that page when its list changes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'decisions-'));
  const source = join(dir, 'list.md');
  writeFileSync(source, markdown);
  const token = 'd'.repeat(64);
  writeFileSync(join(dir, 'list.route.json'), JSON.stringify({ source, project: 'Project', token, statePrefix: join(dir, 'state'), cli: 'mock-orca' }));
  const server = createServer(router(dir));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  writeFileSync(join(dir, 'service.json'), JSON.stringify({ port, secret: 'x' }));
  const link = `http://127.0.0.1:${port}/${token}`;
  const openPages = async () => (await (await fetch(`${link}/open`)).json()).open;
  const gone = new AbortController();
  try {
    assert.equal(await openPages(), 0);
    const shown = /"version":"([0-9a-f]+)"/.exec(await (await fetch(link)).text())[1];
    const reader = (await fetch(`${link}/events`, { signal: gone.signal })).body.getReader();
    const next = async () => new TextDecoder().decode((await reader.read()).value).trim();
    assert.equal(await next(), `data: ${shown}`);
    assert.equal(await openPages(), 1);
    writeFileSync(source, markdown.replace('First?', 'Changed?'));
    assert.notEqual(await next(), `data: ${shown}`);
    gone.abort();
    for (let i = 0; i < 50 && (await openPages()); i++) await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(await openPages(), 0);
  } finally {
    gone.abort();
    server.closeAllConnections();
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a page is opened for a new item only off Windows and when none is open, and always when asked', async () => {
  const link = 'http://127.0.0.1:37931/' + 'e'.repeat(64);
  const answering = (open) => async () => ({ ok: true, json: async () => ({ open }) });
  assert.equal(await shouldOpenPage({ link, fresh: true, platform: 'linux', fetcher: answering(0) }), true);
  assert.equal(await shouldOpenPage({ link, fresh: true, platform: 'linux', fetcher: answering(1) }), false);
  assert.equal(await shouldOpenPage({ link, fresh: true, asked: true, platform: 'linux', fetcher: answering(1) }), true);
  assert.equal(await shouldOpenPage({ link, fresh: false, platform: 'linux', fetcher: answering(0) }), false);
  assert.equal(await shouldOpenPage({ link, fresh: true, platform: 'linux', fetcher: async () => { throw new Error('old server'); } }), true);
  assert.equal(await shouldOpenPage({ link, fresh: true, platform: 'win32', fetcher: answering(0) }), false);
  assert.equal(await shouldOpenPage({ link, fresh: true, asked: true, platform: 'win32', fetcher: answering(0) }), true);
});

const chat = 'orca_session_id:33333333-3333-4333-8333-333333333333';

test('a new item is answered in the chat that lists it, without being named', () => {
  const list = '## Esperando por ele\n\n- **7.** Antiga?\n- **8.** Nova?\n  - A: Sim\n';
  const claimed = claim(list, { known: [7], session: chat });
  assert.deepEqual(readList(claimed).items.map(({ number, session: owner }) => [number, owner]), [[7, undefined], [8, chat]]);
  // the raw id, as the runtime gives it, and no runtime at all
  assert.equal(claim(list, { known: [7], session: chat.replace('orca_session_id:', '') }), claimed);
  assert.equal(claim(list, { known: [7] }), list);
});

test('an item that belongs to another chat stays with it', () => {
  assert.equal(claim(markdown, { known: [3], session: chat }), markdown);
  assert.throws(() => claim(markdown, { known: [], asked: ['1'], session: chat }), /another session/);
});

test('a question wrapped over several lines keeps its text when the chat is recorded', () => {
  for (const newline of ['\n', '\r\n']) {
    const list = ['## Esperando por ele', '', '- **36.** Apertar 3 vezes o interruptor,', '  com a escuta aberta.', '  - Até: 16:50', '', '## Outra'].join(newline);
    const [item] = readList(claim(list, { known: [], session: chat })).items;
    assert.deepEqual([item.title, item.by, item.session], ['Apertar 3 vezes o interruptor, com a escuta aberta.', '16:50', chat]);
  }
});

test('an item nobody can be sent offers no form, and says where to answer', () => {
  const html = page(readList(`## Esperando você\n- **1.** Primeira?\n  - Session: ${session}\n- **2.** Segunda?\n  - A: Sim\n`), 'Casa');
  const [first, orphan] = html.split('<li ').slice(1);
  assert.match(first, /<textarea/);
  assert.doesNotMatch(orphan.split('</ol>')[0], /<textarea|type="radio"|<fieldset/);
  assert.match(orphan, /Responda esta no chat/);
  assert.doesNotMatch(page(readList('## Esperando você\n- **2.** Segunda?\n'), 'Casa'), /<button/);
});

test('another answer goes through after "I did not understand", and the same one is not repeated', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'decisions-'));
  try {
    const source = join(dir, 'list.md');
    const asking = (title) => writeFileSync(source, `## Esperando você\n- **32.** ${title}\n  - Session: ${session}\n  - A: Sim\n`);
    const sent = [];
    const handle = handler({ source, project: 'P', token: 'secret', statePrefix: join(dir, 'state'), cli: 'mock', execute: (_, args) => sent.push(args[3]) });
    const answer = (text) => call(handle, { body: { number: 32, answer: text } });
    asking('Trocar o DNS?');
    assert.deepEqual(outcomes(await answer('N entendi')), [[32, true]]);
    const again = await answer('N entendi');
    assert.deepEqual(outcomes(again), [[32, false]]);
    assert.match(again.data, /já foi enviada/);
    assert.deepEqual(outcomes(await answer('A')), [[32, true]]);
    asking('Trocar o DNS do computador?');
    assert.deepEqual(outcomes(await answer('A')), [[32, true]]);
    assert.deepEqual(sent, ['32: N entendi', '32: A', '32: A']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the page speaks the language of the list when a send fails', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'decisions-'));
  try {
    const source = join(dir, 'list.md');
    writeFileSync(source, `## Esperando você\n- **1.** Primeira?\n  - Session: ${session}\n- **2.** Segunda?\n`);
    const handle = handler({ source, project: 'P', token: 'secret', statePrefix: join(dir, 'state'), cli: 'mock', execute: () => { throw Error('lost'); } });
    assert.match((await call(handle)).data, /Não deu para confirmar o envio/);
    assert.match((await call(handle, { body: { number: 2, answer: 'A' } })).data, /Responda esta no chat/);
    assert.match((await call(handle, { body: { number: 9, answer: 'A' } })).data, /saiu da lista/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a running server with older code is replaced', async () => {
  const { ensureService } = await import('../scripts/service.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'decisions-'));
  try {
    const events = [];
    let state = 'stale';
    await ensureService({
      folder: dir, executable: 'node', script: 'server.mjs', platform: 'linux',
      probe: async () => state,
      stop: async () => { events.push('stop'); state = false; },
      launch: () => { events.push('launch'); state = true; },
    });
    assert.deepEqual(events, ['stop', 'launch']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the service tells which code it runs, and stops only for who knows its secret', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'decisions-'));
  let stopped = 0;
  const server = createServer(router(dir, { stop: () => stopped++ }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = server.address();
    writeFileSync(join(dir, 'service.json'), JSON.stringify({ port, secret: 'hidden' }));
    const link = `http://127.0.0.1:${port}`;
    assert.equal(await (await fetch(`${link}/health/hidden`)).text(), `ready ${codeVersion()}`);
    assert.equal((await fetch(`${link}/stop/wrong`, { method: 'POST' })).status, 404);
    assert.equal((await fetch(`${link}/stop/hidden`)).status, 404);
    assert.equal(stopped, 0);
    assert.equal((await fetch(`${link}/stop/hidden`, { method: 'POST' })).status, 200);
    assert.equal(stopped, 1);
  } finally {
    server.closeAllConnections();
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('all the answers for a chat go in one message, and each chat gets only its own', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'decisions-'));
  try {
    const source = join(dir, 'list.md');
    const item = (n, owner) => `- **${n}.** Pergunta ${n}?\n${owner ? `  - Session: ${owner}\n` : ''}`;
    writeFileSync(source, `## Esperando você\n${item(1, session)}${item(2, second)}${item(3, session)}${item(4)}`);
    const sent = [];
    let broken;
    const execute = (_, args) => { if (args[2] === broken) throw Error('lost'); sent.push(args.slice(2, 4)); };
    const handle = handler({ source, project: 'P', token: 'secret', statePrefix: join(dir, 'state'), cli: 'mock', execute });
    const answers = [1, 2, 3, 4].map((number) => ({ number, answer: `Resposta ${number}` }));
    assert.deepEqual(outcomes(await call(handle, { answers })), [[1, true], [2, true], [3, true], [4, false]]);
    assert.deepEqual(sent, [[session, '1: Resposta 1\n3: Resposta 3'], [second, '2: Resposta 2']]);

    // what was already sent stays out of the next message, and one chat failing doesn't hold the other
    sent.length = 0;
    broken = second;
    const next = [{ number: 1, answer: 'Resposta 1' }, { number: 2, answer: 'B' }, { number: 3, answer: 'B' }];
    assert.deepEqual(outcomes(await call(handle, { answers: next })), [[1, false], [2, false], [3, true]]);
    assert.deepEqual(sent, [[session, '3: B']]);

    assert.equal((await call(handle, { answers: [] })).status, 400);
    assert.equal((await call(handle, { answers: [{ number: 1, answer: 'A' }, { number: 1, answer: 'B' }] })).status, 400);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the page sends every answer in a single request and closes only when all were accepted', async () => {
  const html = page(readList(`## Esperando você\n- **1.** Primeira?\n  - Session: ${session}\n`), 'Casa');
  const script = html.match(/<script>([\s\S]+)<\/script>/)[1];
  const run = async (results) => {
    const requests = [];
    const status = { textContent: '' };
    let click;
    let closed = false;
    const set = (number) => ({
      dataset: { number: String(number) },
      querySelector: (selector) => ({ ':checked': { value: 'A' }, textarea: { value: '' }, legend: { textContent: `${number}` } })[selector],
      querySelectorAll: () => [],
    });
    const button = { addEventListener: (_, handler) => (click = handler) };
    const document = {
      querySelector: (selector) => ({ '#words': { textContent: '{"version":"v"}' }, '[role=status]': status, button })[selector],
      querySelectorAll: () => [set(1), set(2)],
      addEventListener() {},
    };
    const stored = { getItem: () => null, setItem() {} };
    const parts = {
      document, localStorage: stored, location: { pathname: '/secret' }, window: { close: () => (closed = true) },
      BroadcastChannel: class { postMessage() {} }, EventSource: class {}, setTimeout,
      fetch: async (_, { body }) => { requests.push(JSON.parse(body)); return { ok: true, json: async () => ({ results }) }; },
    };
    new Function(...Object.keys(parts), script)(...Object.values(parts));
    await click();
    return { requests, closed, said: status.textContent };
  };
  const good = await run([1, 2].map((number) => ({ number, ok: true, message: 'Enviada.' })));
  assert.deepEqual(good.requests, [{ answers: [{ number: 1, answer: 'A' }, { number: 2, answer: 'A' }] }]);
  assert.deepEqual([good.closed, good.said], [true, '1, 2: Enviada.']);
  const partial = await run([{ number: 1, ok: true, message: 'Enviada.' }, { number: 2, ok: false, message: 'Falhou.' }]);
  assert.deepEqual([partial.closed, partial.said], [false, '1: Enviada. 2: Falhou.']);
});

test('the notification says how many decisions wait, never what they are', () => {
  const xml = toast(readList(markdown), 'Project', 'http://127.0.0.1:1234/secret#n1');
  assert.match(xml, /<text>3 decisions waiting on you<\/text>/);
  assert.doesNotMatch(xml, /First|Second|Unknown/);
});
