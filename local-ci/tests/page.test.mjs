// The page: one server for every project, read-only, and it leaves when nobody uses it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';
import { AT_ONCE, CONFIG, LIMIT, machine, sleep } from './helper.mjs';

const withMachine = (body) => async () => {
  const host = machine();
  try { await body(host); } finally { await host.remove(); }
};
const server = (host) => JSON.parse(readFileSync(join(host.home, 'server.json'), 'utf8'));

test('page', { concurrency: AT_ONCE }, async (t) => {
  await Promise.all([
    t.test('projects, rounds, one round and its log', LIMIT, withMachine(async (host) => {
      const config = { ...CONFIG, jobs: [CONFIG.jobs[0], { ...CONFIG.jobs[1], when: ['src'] }] };
      const shop = host.project('loja', { config });
      const bakery = host.project('Padaria São José');
      assert.equal((await bakery.cli('install')).status, 0);
      await bakery.tested();
      await shop.cli('install');
      await shop.tested();
      shop.control({ test: { 'test/a.test.js': 9, 'test/b.test.js': 1 } });
      await shop.tested(shop.commit({ 'src/b.txt': '1' }, 'break <script>alert(1)</script>'));

      assert.equal((await shop.cli('open')).status, 0);
      const { path } = host.screen().at(-1);
      assert.match(path, /^\/loja-[0-9a-f]{4}\/$/);
      const base = `http://127.0.0.1:${server(host).port}`;
      const get = async (url, options) => { const reply = await fetch(base + url, options); return { status: reply.status, text: await reply.text(), headers: reply.headers }; };

      const home = await get('/');
      assert.match(home.text, /loja[\s\S]*padaria-sao-jose-[0-9a-f]{4}[\s\S]*Padaria São José/);
      assert.match(home.text, /Failed: test\/a\.test\.js/);
      const list = await get(path);
      assert.match(list.text, /main is failing/);
      assert.match(list.text, /Flaky tests[\s\S]*test\/b\.test\.js/);
      assert.doesNotMatch(list.text, /<script>alert/);
      const [, prompt] = /data-prompt="([^"]+)"/.exec(list.text);
      assert.match(prompt, /Reproduce: `node runner\.mjs test &quot;test\/a\.test\.js&quot;`/);
      assert.match(prompt, /Last commit that passed: [0-9a-f]{7} &quot;start&quot;/);
      const round = await get(`${path}2`);
      assert.match(round.text, /Repeat: test\/a\.test\.js/);
      assert.match(round.text, /class="mark"><span> FAIL {2}test\/a\.test\.js/);
      assert.match((await get(`${path}2/log`)).text, /\$ node runner\.mjs test/);

      assert.deepEqual(await Promise.all([`${path}9`, '/nobody-0000/', `${path}../../x`, '/app/app.css', `${path}2/log/..%2f`].map(async (url) => (await get(url)).status)), [404, 404, 404, 404, 404]);
      assert.equal((await get('/', { method: 'POST' })).status, 405);
      const foreign = await new Promise((done) => request(base, { headers: { host: 'evil.example' } }, (reply) => done(reply.resume().statusCode)).end());
      assert.equal(foreign, 403);
      assert.match(home.headers.get('content-security-policy'), /default-src 'none'/);
      assert.equal(home.headers.get('access-control-allow-origin'), null);
      for (const name of ['/app.css', '/start.js', '/live.js', '/morph.js', '/icon.svg']) assert.equal((await get(name)).status, 200, name);

      const status = (await shop.alias('status')).stdout;
      assert.match(status, new RegExp(`page: http://localhost:${server(host).port}${path}`));
    })),

    t.test('an open tab is told of news and of the round that was clicked; only one server', LIMIT, withMachine(async (host) => {
      host.env.LOCAL_CI_LANG = 'pt-BR';
      const p = host.project();
      await p.cli('install');
      await p.tested();
      await Promise.all([p.cli('open'), p.cli('open')]);
      const { port, pid } = server(host);
      const reply = await fetch(`http://localhost:${port}/events`);
      let heard = '';
      (async () => { for await (const chunk of reply.body) heard += Buffer.from(chunk).toString(); })().catch(() => {});
      const hears = async (pattern) => { for (let i = 0; i < 100 && !pattern.test(heard); i++) await sleep(50); assert.match(heard, pattern); };
      await hears(/event: change/);
      heard = '';
      writeFileSync(join(host.home, 'asked.json'), JSON.stringify({ path: '/loja-0000/7', at: Date.now() }));
      await hears(/event: go\ndata: \d+ \/loja-0000\/7\n/);
      writeFileSync(join(host.home, 'asked.json'), JSON.stringify({ path: '//evil.example', at: Date.now() + 1 }));
      await sleep(1200);
      assert.doesNotMatch(heard, /evil/);
      const page = await (await fetch(`http://localhost:${port}/`)).text();
      assert.match(page, /lang="pt-BR"[\s\S]*CI local/);
      await p.cli('open');
      assert.equal(server(host).pid, pid);
      await reply.body.cancel().catch(() => {});
    })),

    t.test('the click on the notification opens that round, and nothing else', LIMIT, withMachine(async (host) => {
      const p = host.project();
      for (const address of ['local-ci:loja-1a2b/7', 'local-ci://loja-1a2b/8/', 'local-ci:loja/7" --home x', 'https://evil.example', 'local-ci:../7']) await p.cli('click', address);
      assert.deepEqual(host.screen().map((event) => event.path), ['/loja-1a2b/7', '/loja-1a2b/8']);
    })),

    t.test('without use it ends by itself, and the next `open` brings it back', LIMIT, withMachine(async (host) => {
      host.env.LOCAL_CI_IDLE_MS = '400';
      const p = host.project();
      await p.cli('open');
      for (let i = 0; i < 100 && existsSync(join(host.home, 'server.json')); i++) await sleep(50);
      assert.equal(existsSync(join(host.home, 'server.json')), false);
      assert.equal((await p.cli('open')).status, 0);
    })),
  ]);
});
