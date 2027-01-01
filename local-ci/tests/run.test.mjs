// The rounds: what the hook starts, what is repeated, what turns red, and one at a time on the whole machine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AT_ONCE, CONFIG, LIMIT, machine, sleep } from './helper.mjs';

const withMachine = (body) => async () => {
  const host = machine();
  try { await body(host); } finally { await host.remove(); }
};
const jobs = (entry) => entry.jobs.filter(({ name }) => name !== 'setup').map(({ name, status }) => `${name} ${status}`);

test('rounds', { concurrency: AT_ONCE }, async (t) => {
  const it = (name, body) => t.test(name, LIMIT, withMachine(body));
  await Promise.all([
    it('a commit really releases the runner, and the result is there through the alias', async (host) => {
      const p = host.project();
      assert.equal((await p.cli('install')).status, 0);
      const first = await p.tested();
      assert.deepEqual([first.result, first.failures], ['green', []]);
      assert.deepEqual(p.calls(), ['setup', 'lint', 'test']);
      const started = Date.now();
      const sha = p.commit({ 'src/b.js': 'new' });
      assert.ok(Date.now() - started < 5000, 'the hook gives the terminal back');
      assert.equal((await p.tested(sha)).green, sha);
      assert.ok(existsSync(join(p.worktree, 'src/b.js')), 'the worktree is on the tested commit');
      const text = (await p.alias('status')).stdout;
      assert.match(text, new RegExp(`✓ main ${sha.slice(0, 7)}`));
      assert.deepEqual(host.screen(), [], 'green from the start says nothing');
    }),

    it('a merge counts; another branch and a detached head do not', async (host) => {
      const p = host.project();
      await p.cli('install');
      await p.tested();
      p.git('switch', '-q', '-c', 'feature');
      p.commit({ 'src/c.js': 'c' });
      p.git('switch', '-q', '--detach');
      p.commit({ 'src/d.js': 'd' });
      assert.equal(existsSync(join(p.state, 'pending')), false);
      p.git('switch', '-q', 'main');
      p.git('merge', '-q', '--no-edit', 'feature');
      assert.equal((await p.tested()).result, 'green');
    }),

    it('a file that fails is repeated alone: still failing is red, passing is flaky; notifies only when it turns', async (host) => {
      const p = host.project();
      await p.cli('install');
      const good = (await p.tested()).tested;
      p.control({ test: { 'test/a.test.js': 9, 'test/b.test.js': 1 } });
      const bad = p.commit({ 'src/b.js': '1' }, 'break it');
      const red = await p.tested(bad);
      assert.deepEqual([red.result, red.failures, red.flaky, red.green], ['red', ['test/a.test.js'], { 'test/b.test.js': 1 }, good]);
      assert.deepEqual(red.range, { from: good, commits: 1 });
      assert.deepEqual(p.calls().slice(-3), ['test', 'test test/a.test.js', 'test test/b.test.js']);
      const entry = p.history().at(-1);
      assert.deepEqual([entry.suspects.green.sha, entry.suspects.commits.map((c) => c.subject)], [good, ['break it']]);
      assert.match(entry.evidence[0].log, /AssertionError/);
      assert.equal(entry.evidence[0].reproduce, 'node runner.mjs test "test/a.test.js"');

      await p.tested(p.commit({ 'src/b.js': '2' }));
      assert.equal(host.screen().filter((e) => e.type === 'notification').length, 1, 'still red says nothing new');
      p.control({ test: { 'test/b.test.js': 1 } });
      const back = await p.tested(p.commit({ 'src/b.js': '3' }));
      assert.deepEqual([back.result, back.flaky['test/b.test.js'], back.brokenSince], ['green', 2, undefined]);
      const notices = host.screen().filter((e) => e.type === 'notification');
      assert.deepEqual(notices.map((e) => e.title), ['loja: main is failing', 'loja: main is passing again']);
      assert.match((await p.cli('status')).stdout, /test\/b\.test\.js/);
    }),

    it('a job without a file to repeat runs once more whole', async (host) => {
      const p = host.project();
      p.control({ lint: { '*': 1 } });
      await p.cli('install');
      const flaky = await p.tested();
      assert.deepEqual([flaky.result, flaky.flaky], ['green', { lint: 1 }]);
      p.control({ lint: { '*': 9 } });
      const red = await p.tested(p.commit({ 'src/b.js': '1' }));
      assert.deepEqual([red.result, red.failures], ['red', ['lint']]);
      assert.deepEqual(p.calls().slice(-4), ['setup', 'lint', 'lint', 'test'], 'the other jobs still run');
    }),

    it('a failure no file explains, like the coverage limit, stays red even when the files pass alone', async (host) => {
      const p = host.project();
      p.control({ test: { 'test/a.test.js': 1 }, says: 'ERROR: Coverage for lines (70%) does not meet global threshold (80%)' });
      await p.cli('install');
      assert.deepEqual((await p.tested()).failures, ['test']);
    }),

    it('setup that fails is red and runs nothing else', async (host) => {
      const p = host.project();
      p.control({ setup: { '*': 9 } });
      await p.cli('install');
      assert.deepEqual((await p.tested()).failures, ['setup']);
      assert.deepEqual(p.calls(), ['setup']);
    }),

    it('`when` skips a job until its paths change, and repeats it while it is red', async (host) => {
      const config = { ...CONFIG, jobs: [CONFIG.jobs[0], { ...CONFIG.jobs[1], when: ['src', ':(exclude)src/docs'] }] };
      const p = host.project('loja', { config });
      await p.cli('install');
      await p.tested();
      await p.tested(p.commit({ 'readme.md': '1' }));
      assert.deepEqual(jobs(p.history().at(-1)), ['lint passed', 'test skipped']);
      await p.tested(p.commit({ 'src/docs/x.md': '1' }));
      assert.deepEqual(jobs(p.history().at(-1)), ['lint passed', 'test skipped']);
      p.control({ test: { 'test/a.test.js': 2 } });
      await p.tested(p.commit({ 'src/b.js': '1' }));
      assert.deepEqual(jobs(p.history().at(-1)), ['lint passed', 'test failed']);
      const fixed = await p.tested(p.commit({ 'readme.md': '2' }));
      assert.deepEqual([jobs(p.history().at(-1)), fixed.result], [['lint passed', 'test passed'], 'green']);
    }),

    it('commits during a round: it goes to the end, then only the newest is tested', async (host) => {
      const p = host.project();
      p.control({ sleep: 700 });
      await p.cli('install');
      const first = p.git('rev-parse', 'HEAD');
      for (let i = 0; i < 100 && !p.calls().includes('lint'); i++) await sleep(50);
      p.commit({ 'src/b.js': '1' }, 'skipped one');
      const last = p.commit({ 'src/b.js': '2' });
      p.control({});
      await p.tested(last);
      assert.deepEqual(p.history().map((e) => [e.sha, e.skippedCommits.map((c) => c.subject)]), [[first, []], [last, ['skipped one']]]);
    }),

    it('an error of the CI itself is a red round: a broken local-ci.json, a folder without the mark', async (host) => {
      const p = host.project();
      await p.cli('install');
      await p.tested();
      const red = await p.tested(p.commit({ 'local-ci.json': '{ "branch": "main", "jbos": [] }' }));
      assert.equal(red.result, 'red');
      assert.match(red.failures[0], /local-ci\.json.*jbos/);
      p.git('worktree', 'remove', '--force', p.worktree);
      p.commit({ 'local-ci.json': CONFIG });
      assert.equal((await p.tested()).result, 'green', 'a deleted worktree comes back');
      p.git('worktree', 'remove', '--force', p.worktree);
      p.git('worktree', 'add', '-q', '--detach', p.worktree);
      writeFileSync(join(p.worktree, 'draft.md'), 'not committed');
      const refused = await p.tested(p.commit({ 'src/b.js': '1' }));
      assert.match(refused.failures[0], /not the CI's worktree/);
      assert.ok(existsSync(join(p.worktree, 'draft.md')), 'nothing was touched');
    }),

    it('copies only the files named in `copy`, and says which one is missing', async (host) => {
      const config = { ...CONFIG, copy: ['.env.test'] };
      const p = host.project('loja', { config, files: { '.gitignore': '.env*\n' } });
      p.write({ '.env': 'SECRET=1', '.env.test': 'A=1' });
      await p.cli('install');
      assert.equal((await p.tested()).result, 'green');
      assert.deepEqual([readFileSync(join(p.worktree, '.env.test'), 'utf8'), existsSync(join(p.worktree, '.env'))], ['A=1', false]);
      rmSync(join(p.dir, '.env.test'));
      assert.match((await p.tested(p.commit({ 'src/b.js': '1' }))).failures[0], /\.env\.test/);
    }),

    it('a job past its time limit is stopped with everything it opened', async (host) => {
      const config = { branch: 'main', jobs: [{ name: 'hangs', run: 'node hang.mjs', timeout: 0.03 }] };
      const hang = `import { spawn } from 'node:child_process'; import { writeFileSync } from 'node:fs';
const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'inherit' }); writeFileSync('../child.txt', String(child.pid)); setInterval(() => {}, 1000);`;
      const p = host.project('loja', { config, files: { 'hang.mjs': hang } });
      await p.cli('install');
      assert.deepEqual((await p.tested()).failures, ['hangs']);
      assert.match(p.history()[0].evidence[0].log, /time limit/);
      assert.throws(() => process.kill(Number(readFileSync(join(p.parent, 'child.txt'), 'utf8')), 0), 'the grandchild is gone');
    }),

    it('commands run as in a CI, without what the committing terminal carried', async (host) => {
      Object.assign(host.env, { CLAUDECODE: '1', npm_config_x: '1', FORCE_COLOR: '1' });
      const p = host.project();
      p.control({ env: true });
      await p.cli('install');
      await p.tested();
      const env = JSON.parse(readFileSync(join(p.parent, 'env.json'), 'utf8'));
      assert.deepEqual([env.CI, env.LOCAL_CI, env.HUSKY], ['true', '1', '0']);
      assert.deepEqual(Object.keys(env).filter((name) => /^(GIT_DIR|GIT_INDEX|CLAUDECODE|npm_config_x|FORCE_COLOR|LOCAL_CI_)/i.test(name)), []);
    }),

    it('two projects never run together, and both finish', async (host) => {
      const clock = `import { appendFileSync } from 'node:fs'; const at = (w) => appendFileSync('../../clock.txt', w + '\\n');
at('in'); await new Promise((done) => setTimeout(done, 400)); at('out');`;
      const config = { branch: 'main', jobs: [{ name: 'clock', run: 'node clock.mjs' }] };
      const [a, b] = ['loja', 'padaria'].map((name) => host.project(name, { config, files: { 'clock.mjs': clock } }));
      await Promise.all([a.cli('install'), b.cli('install')]);
      await Promise.all([a.tested(), b.tested()]);
      await Promise.all([a.tested(a.commit({ 'src/b.js': '1' })), b.tested(b.commit({ 'src/b.js': '1' }))]);
      const marks = readFileSync(join(host.root, 'clock.txt'), 'utf8').trim().split('\n');
      assert.deepEqual(marks, Array.from({ length: 4 }, () => ['in', 'out']).flat());
    }),

    it('`run` tests the newest commit again after something outside git changed, waits and exits with the result', async (host) => {
      const p = host.project();
      p.control({ lint: { '*': 2 }, sleep: 300 });
      await p.cli('install');
      const red = await p.cli('run');
      assert.deepEqual([red.status, p.history().length], [1, 1], 'the round of this commit was already on its way');
      const green = await p.cli('run');
      assert.deepEqual([green.status, p.history().length], [0, 2], green.stdout + green.stderr);
    }),
  ]);
});
