// Installing beside hooks that already exist, twice, and taking everything out again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { AT_ONCE, ENGINE, LIMIT, machine, run } from './helper.mjs';

const withMachine = (body) => async () => {
  const host = machine();
  try { await body(host); } finally { await host.remove(); }
};
const SH = '#!/bin/sh\necho "$0 $1" >> ../own.txt\nexit 0\n';
const own = (p) => (existsSync(join(p.parent, 'own.txt')) ? readFileSync(join(p.parent, 'own.txt'), 'utf8').trim().split('\n').length : 0);
const hooksOf = (dir) => Object.fromEntries(readdirSync(dir).filter((n) => !n.endsWith('.sample')).sort().map((n) => [n, readFileSync(join(dir, n), 'latin1')]));
const executable = (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); chmodSync(path, 0o755); };

/** Installs, commits, checks that both the CI and the owner's hook ran, uninstalls and checks that nothing is left. */
async function around(p, folder) {
  const before = hooksOf(folder);
  const config = p.git('config', '--local', '--list');
  const exclude = readFileSync(join(p.dir, '.git/info/exclude'), 'utf8');
  for (let i = 0; i < 2; i++) {
    const { status, stderr } = await p.cli('install');
    assert.equal(status, 0, stderr);
  }
  await p.tested();
  const ran = own(p);
  assert.equal(p.git('status', '--porcelain').replace(/^.. AGENTS\.md$/m, ''), '', 'only AGENTS.md shows up in git');
  const sha = p.commit({ 'src/b.js': 'x' });
  await p.tested(sha);
  assert.equal(own(p), ran + 1, "the owner's post-commit ran once");
  assert.equal(p.history().length, 2, 'installed twice, tested once per commit');
  assert.equal((await p.cli('uninstall')).status, 0);
  assert.deepEqual(hooksOf(folder), before);
  assert.equal(p.git('config', '--local', '--list'), config);
  assert.equal(readFileSync(join(p.dir, '.git/info/exclude'), 'utf8'), exclude);
  p.commit({ 'src/b.js': 'y' });
  assert.equal(own(p), ran + 2);
}

test('install', { concurrency: AT_ONCE }, async (t) => {
  const it = (name, body) => t.test(name, LIMIT, withMachine(body));
  await Promise.all([
    it('.git/hooks with shell hooks, one of them ending early', async (host) => {
      const p = host.project();
      executable(join(p.dir, '.git/hooks/post-commit'), SH);
      executable(join(p.dir, '.git/hooks/pre-commit'), '#!/bin/sh\nexit 0\n');
      await around(p, join(p.dir, '.git/hooks'));
    }),

    it('.git/hooks with a hook in another language', async (host) => {
      const p = host.project();
      executable(join(p.dir, '.git/hooks/post-commit'), "#!/usr/bin/env node\nrequire('node:fs').appendFileSync('../own.txt', 'node\\n');\n");
      await around(p, join(p.dir, '.git/hooks'));
    }),

    it('core.hooksPath with a versioned post-commit: the file is not touched', async (host) => {
      const p = host.project('loja', { files: { '.githooks/post-commit': SH, '.githooks/commit-msg': '#!/bin/sh\ngrep -q bad "$1" && exit 1\nexit 0\n' } });
      for (const name of ['post-commit', 'commit-msg']) { chmodSync(join(p.dir, '.githooks', name), 0o755); p.git('update-index', '--chmod=+x', `.githooks/${name}`); }
      p.git('commit', '-qm', 'modes', '--allow-empty');
      p.git('config', 'core.hooksPath', '.githooks');
      await p.cli('install');
      await p.tested();
      assert.throws(() => p.commit({ 'src/z.js': '' }, 'bad message'), "the owner's commit-msg still refuses");
      p.git('reset', '-q', '--hard');
      await p.cli('uninstall');
      await around(p, join(p.dir, '.githooks'));
    }),

    it('core.hooksPath shared by every project of the user: nothing is written there', async (host) => {
      const shared = join(host.root, 'shared hooks');
      executable(join(shared, 'post-commit'), SH);
      writeFileSync(host.env.GIT_CONFIG_GLOBAL, `${readFileSync(host.env.GIT_CONFIG_GLOBAL, 'utf8')}\thooksPath = ${shared.replaceAll('\\', '/')}\n`);
      const p = host.project();
      const before = hooksOf(shared);
      await p.cli('install');
      assert.deepEqual(hooksOf(shared), before);
      await p.tested();
      await p.cli('uninstall');
      await around(p, shared);
    }),

    it('husky 9: survives `husky` running again on the next npm install', async (host) => {
      const p = host.project('loja', { files: { '.husky/pre-commit': 'exit 0\n' } });
      const husky = () => {
        const wrapper = '#!/usr/bin/env sh\n. "$(dirname "$0")/h"';
        for (const name of ['pre-commit', 'post-commit', 'post-merge']) executable(join(p.dir, '.husky/_', name), wrapper);
        writeFileSync(join(p.dir, '.husky/_/h'), '#!/usr/bin/env sh\nn=$(basename "$0")\ns=$(dirname "$(dirname "$0")")/$n\n[ ! -f "$s" ] && exit 0\nsh -e "$s" "$@"\n');
        writeFileSync(join(p.dir, '.husky/_/.gitignore'), '*');
        p.git('config', 'core.hooksPath', '.husky/_');
      };
      husky();
      await p.cli('install');
      await p.tested();
      husky();
      await p.tested(p.commit({ 'src/b.js': '1' }));
      assert.equal(p.git('status', '--porcelain'), '');
      await p.cli('uninstall');
      assert.deepEqual(readdirSync(join(p.dir, '.husky')).sort(), ['_', 'pre-commit']);
    }),

    it('lefthook: its post-commit keeps running, and `status` puts back what its reinstall erased', async (host) => {
      const p = host.project('loja', { files: { 'lefthook.yml': 'post-commit:\n  commands: {}\n' } });
      const generated = '#!/bin/sh\n\nif [ "$LEFTHOOK" = "0" ]; then\n  exit 0\nfi\ncall_lefthook()\n{\n  echo "$@" >> ../own.txt\n}\n\ncall_lefthook run "post-commit" "$@"\n';
      const hook = join(p.dir, '.git/hooks/post-commit');
      executable(hook, generated);
      await p.cli('install');
      await p.tested();
      executable(hook, generated);
      const { stdout } = await p.cli('status');
      assert.match(stdout, /hooks/);
      await p.tested(p.commit({ 'src/b.js': '1' }));
      assert.equal(own(p), 1);
      await p.cli('uninstall');
      assert.equal(readFileSync(hook, 'utf8'), generated);
    }),

    it('no hook at all, twice, with the alias; then everything out and the worktree of someone else kept', async (host) => {
      const p = host.project('loja', { files: { 'AGENTS.md': '# Loja\n\nOur rules.\n' } });
      for (let i = 0; i < 2; i++) assert.equal((await p.cli('install')).status, 0);
      const text = readFileSync(join(p.dir, 'AGENTS.md'), 'utf8');
      assert.equal(text.split('git local-ci status').length > 1 && text.split('<!-- local-ci:start').length, 2);
      assert.match(text, /^# Loja\n\nOur rules\.\n/);
      assert.equal(p.git('worktree', 'list').split('\n').length, 2);
      await p.tested();
      // from another worktree of the same clone
      p.git('worktree', 'add', '-q', join(p.parent, 'other'), '-b', 'other');
      assert.match((await run('git', ['local-ci', 'status', '--line'], { cwd: join(p.parent, 'other'), env: host.env })).stdout, /✓/);
      assert.equal((await p.alias('uninstall')).status, 0);
      assert.deepEqual([existsSync(p.state), existsSync(p.worktree), existsSync(join(p.parent, 'other'))], [false, false, true]);
      assert.notEqual((await p.alias('status')).status, 0);
      assert.deepEqual([(await p.cli('status', '--line')).status, (await p.cli('uninstall')).status], [0, 0]);
      assert.deepEqual(hooksOf(join(p.dir, '.git/hooks')), {});
    }),

    it('uninstall during a round stops it, and leaves a worktree without the mark alone', async (host) => {
      const p = host.project();
      p.control({ sleep: 60_000 });
      await p.cli('install');
      for (let i = 0; i < 100 && !p.calls().length; i++) await new Promise((done) => setTimeout(done, 50));
      const { pid } = await p.status();
      await rm(join(p.dir, '.git/worktrees/loja-ci/local-ci-worktree.json'));
      const { stdout } = await p.cli('uninstall');
      assert.match(stdout, /was left/);
      assert.ok(existsSync(p.worktree));
      assert.throws(() => process.kill(pid, 0));
    }),

    it('a clone without the CI commits and runs as if nothing existed', async (host) => {
      const p = host.project();
      await p.cli('install');
      await p.tested();
      const clone = join(p.parent, 'clone');
      execFileSync('git', ['clone', '-q', p.dir, clone], { env: host.env });
      const commit = await run('git', ['commit', '--allow-empty', '-m', 'x'], { cwd: clone, env: host.env });
      assert.deepEqual([commit.status, commit.stderr], [0, '']);
      assert.equal(existsSync(join(clone, '.git/local-ci')), false);
    }),

    it('the engine gone, or node gone, never gets in the way of a commit', async (host) => {
      const p = host.project();
      const copy = join(host.root, 'skill copy');
      execFileSync(process.execPath, ['-e', 'require("node:fs").cpSync(process.argv[1], process.argv[2], { recursive: true })', dirname(ENGINE), copy]);
      await run(process.execPath, [join(copy, 'local-ci.mjs'), 'install'], { cwd: p.dir, env: host.env });
      await p.tested();
      renameSync(copy, `${copy} moved`);
      const commit = await run('git', ['commit', '--allow-empty', '-m', 'x'], { cwd: p.dir, env: host.env });
      assert.deepEqual([commit.status, commit.stderr], [0, '']);
      const alias = await p.alias('status');
      assert.notEqual(alias.status, 0);
      assert.match(alias.stderr, /local-ci skill/);
    }),

    it('the skill reached through a symbolic link, inside the project', async (host) => {
      const p = host.project('loja', { files: { '.gitignore': '.claude\n' } });
      mkdirSync(join(p.dir, '.claude/skills'), { recursive: true });
      const link = join(p.dir, '.claude/skills/local-ci');
      symlinkSync(dirname(dirname(ENGINE)), link, 'junction');
      const { status, stderr } = await run(process.execPath, [join(link, 'scripts/local-ci.mjs'), 'install'], { cwd: p.dir, env: host.env });
      assert.equal(status, 0, stderr);
      await rm(link);
      assert.equal((await p.tested(p.commit({ 'src/b.js': '1' }))).result, 'green', 'the link is not needed afterwards');
    }),

    it('says what is wrong before changing anything', async (host) => {
      const p = host.project('loja', { config: { branch: 'main', jobs: [{ name: 'test', run: 'x', retry: 'vitest' }] } });
      const bad = await p.cli('install');
      assert.equal(bad.status, 1);
      assert.match(bad.stderr, /jobs\[0\]\.retry.*\{file\}/);
      p.write({ 'local-ci.json': { branch: 'master', jobs: [{ name: 'test', run: 'x' }] } });
      assert.match((await p.cli('install')).stderr, /branch "master"/);
      assert.equal(existsSync(p.state), false);
      assert.deepEqual(hooksOf(join(p.dir, '.git/hooks')), {});
    }),

    it('with Orca, its worktree and card; when Orca does not know the project, plain git', async (host) => {
      const fake = join(host.root, 'orca.mjs');
      const log = join(host.root, 'orca.txt');
      writeFileSync(fake, `import { appendFileSync, existsSync } from 'node:fs'; import { execFileSync } from 'node:child_process';
const args = process.argv.slice(2); appendFileSync(${JSON.stringify(log)}, JSON.stringify(args) + '\\n');
const at = (name) => args[args.indexOf(name) + 1];
if (existsSync(${JSON.stringify(join(host.root, 'unknown'))})) process.exit(1);
if (args[1] === 'create') { const repo = at('--repo').slice(5); const path = repo + '-orca'; execFileSync('git', ['worktree', 'add', '-q', '-b', 'me/ci', path], { cwd: repo }); console.log(JSON.stringify({ result: { worktree: { path } } })); }
if (args[1] === 'rm') execFileSync('git', ['worktree', 'remove', '--force', at('--worktree').slice(5)], { cwd: ${JSON.stringify(host.root)} + '/loja/loja' });`);
      host.env.LOCAL_CI_ORCA = fake;
      const p = host.project();
      await p.cli('install');
      await p.tested();
      const calls = () => readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
      assert.ok(calls().some((args) => args[1] === 'set' && args.some((arg) => /^CI ✓ /.test(arg))));
      p.control({ lint: { '*': 9 } });
      await p.tested(p.commit({ 'src/b.js': '1' }));
      const card = calls().at(-1);
      assert.ok(card.includes('--unread') && card.some((arg) => /^CI ✗ lint/.test(arg)), JSON.stringify(card));
      await p.cli('uninstall');
      assert.equal(existsSync(`${p.dir}-orca`), false);
      assert.equal(p.git('branch', '--list', 'me/ci'), '');
      writeFileSync(join(host.root, 'unknown'), '');
      await p.cli('install');
      assert.ok(existsSync(p.worktree));
      await p.tested();
    }),
  ]);
});
