import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { handler } from '../scripts/server.mjs';
import { readList } from '../scripts/list.mjs';
import { toast } from '../scripts/toast.mjs';

const session = 'orca_session_id:11111111-1111-4111-8111-111111111111';
const second = 'orca_session_id:22222222-2222-4222-8222-222222222222';
const markdown = `## Waiting on the user\n- **1.** First?\n  - Session: ${session}\n  - A: Yes\n- **2.** Second?\n  - Session: ${second}\n  - B: No\n- **3.** Unknown?\n  - A: Yes\n`;
function call(handle, { method = 'POST', url = '/secret/answer', body = { number: 1, answer: 'A' }, headers = {} } = {}) {
  const req = Readable.from([JSON.stringify(body)]); req.method = method; req.url = url; req.socket = { localPort: 1234 };
  req.headers = { host: '127.0.0.1:1234', origin: 'http://127.0.0.1:1234', 'x-decision-token': 'secret', 'content-type': 'application/json', ...headers };
  let status, data; const res = { writeHead(code) { status = code; }, end(value) { data = value; } };
  return handle(req, res).then(() => ({ status, data }));
}
test('page, authenticated submissions, per-item routing and durable duplicate handling', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'decisions-')); try {
    const source = join(dir, 'list.md'); writeFileSync(source, markdown);
    const calls = [];
    const handle = handler({ source, project: 'Project', token: 'secret', statePrefix: join(dir, 'state'), cli: 'mock-orca', execute: (...args) => { calls.push(args); return '{}'; } });
    const html = await call(handle, { method: 'GET', url: '/secret' });
    assert.equal(html.status, 200); assert.match(html.data, /First\?/); assert.match(html.data, /Send answers/);
    assert.equal((await call(handle, { headers: { origin: 'http://attacker' } })).status, 403);
    assert.equal((await call(handle, { headers: { 'x-decision-token': 'wrong' } })).status, 403);
    assert.equal((await call(handle, { body: { number: 3, answer: 'A' } })).status, 400);
    assert.equal((await call(handle)).status, 200);
    assert.equal((await call(handle)).status, 409);
    assert.equal((await call(handle, { body: { number: 1, answer: 'other' } })).status, 409);
    assert.equal((await call(handle, { body: { number: 2, answer: 'B' } })).status, 200);
    assert.equal(calls.length, 2); assert.equal(calls[0][0], 'mock-orca'); assert.deepEqual(calls[0][1].slice(0, 4), ['agent', 'send', session, '1: A']); assert.equal(calls[1][1][2], second);
    const xml = toast(readList(markdown), 'Project', 'http://127.0.0.1:1234/secret#n1');
    assert.match(xml, /scenario="reminder"/); assert.match(xml, /secret#n1/); assert.match(xml, /arguments="snooze"/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('ambiguous failure is persisted and never resent', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'decisions-')); try {
    const source = join(dir, 'list.md'); writeFileSync(source, markdown); let calls = 0;
    const config = { source, project: 'Project', token: 'secret', statePrefix: join(dir, 'state'), cli: 'mock-orca', execute: () => { calls++; throw Error('lost reply'); } };
    assert.equal((await call(handler(config))).status, 502);
    const retry = await call(handler(config)); assert.equal(retry.status, 409); assert.match(retry.data, /uncertain/); assert.equal(calls, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
