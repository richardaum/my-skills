// Disposable projects for the tests: git for real, its own home and port, no notification, no browser, no Orca, no network.
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

export { sleep };
export const ENGINE = fileURLToPath(new URL('../scripts/local-ci.mjs', import.meta.url));

/** Each test has its own project and home, so they can overlap. `LOCAL_CI_TESTS=1` runs one at a time, for a busy computer. */
export const AT_ONCE = Number(process.env.LOCAL_CI_TESTS || 4);
export const LIMIT = { timeout: 180_000 };

// A test runner in miniature. `../control.json` sits beside the project and its CI worktree, and says what fails how many times.
const RUNNER = `import { existsSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
const control = '../control.json';
const [kind, only] = process.argv.slice(2);
appendFileSync('../calls.txt', [kind, only].filter(Boolean).join(' ') + '\\n');
const plan = existsSync(control) ? JSON.parse(readFileSync(control, 'utf8')) : {};
if (plan.sleep) { const ms = plan.sleep; await new Promise((done) => setTimeout(done, ms)); }
if (plan.env) writeFileSync('../env.json', JSON.stringify(process.env));
const failing = Object.entries(plan[kind] ?? {}).filter(([file, times]) => times > 0 && (!only || only === file));
for (const [file] of failing) { plan[kind][file] -= 1; console.log(file === '*' ? 'something broke' : \` FAIL  \${file} > does it\\nAssertionError: expected 1 to be 2\`); }
if (failing.length) writeFileSync(control, JSON.stringify(plan));
if (plan.says) console.log(plan.says);
process.exitCode = failing.length ? 1 : 0;
`;

export const CONFIG = {
  branch: 'main',
  setup: 'node runner.mjs setup',
  jobs: [
    { name: 'lint', run: 'node runner.mjs lint' },
    { name: 'test', run: 'node runner.mjs test', retry: 'node runner.mjs test {file}' },
  ],
};

let port = 41000 + Math.floor(Math.random() * 7000);

export function machine() {
  // a space and accents in every path of every test
  const root = mkdtempSync(join(tmpdir(), 'ci José & cia '));
  const home = join(root, 'casa própria');
  port += 20;
  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(GIT_|LOCAL_CI|ORCA_|NODE_TEST_CONTEXT)/.test(name))),
    GIT_CONFIG_GLOBAL: join(root, 'gitconfig'),
    GIT_CONFIG_NOSYSTEM: '1',
    LOCAL_CI_HOME: home,
    LOCAL_CI_PORT: String(port),
    LOCAL_CI_SIMULATE: join(root, 'screen.jsonl'),
    LOCAL_CI_ORCA: 'off',
    LOCAL_CI_LANG: 'en',
  };
  writeFileSync(join(root, 'gitconfig'), '[user]\n\tname = t\n\temail = t@t\n[core]\n\tautocrlf = false\n');
  const projects = [];
  const self = {
    root,
    home,
    env,
    port,
    /** What would have appeared on the screen: notifications, browser tabs. */
    screen: () => (existsSync(env.LOCAL_CI_SIMULATE) ? readFileSync(env.LOCAL_CI_SIMULATE, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : []),
    project(name = 'loja', options = {}) {
      const made = project(self, name, options);
      projects.push(made);
      return made;
    },
    async remove() {
      for (const one of projects) await one.cli('uninstall');
      try { process.kill(JSON.parse(readFileSync(join(home, 'server.json'), 'utf8')).pid); } catch { /* not running */ }
      await rm(root, { recursive: true, force: true, maxRetries: 50, retryDelay: 100 });
    },
  };
  return self;
}

function project(host, name, { config = CONFIG, files = {} }) {
  const parent = join(host.root, name);
  const dir = join(parent, name);
  mkdirSync(dir, { recursive: true });
  const git = (...args) => execFileSync('git', args, { cwd: dir, env: host.env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const write = (content) => {
    for (const [path, text] of Object.entries(content)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), typeof text === 'string' ? text : JSON.stringify(text, null, 2));
    }
  };
  const self = {
    name,
    dir,
    parent,
    git,
    write,
    state: join(dir, '.git', 'local-ci'),
    worktree: `${dir}-ci`,
    commit(content, message = Object.keys(content).join(', ')) {
      write(content);
      git('add', '-A');
      git('commit', '-qm', message);
      return git('rev-parse', 'HEAD');
    },
    control: (plan) => writeFileSync(join(parent, 'control.json'), JSON.stringify(plan)),
    calls: () => (existsSync(join(parent, 'calls.txt')) ? readFileSync(join(parent, 'calls.txt'), 'utf8').trim().split('\n') : []),
    forget: () => writeFileSync(join(parent, 'calls.txt'), ''),
    /** The engine, without blocking the test, so that two projects can really run together. */
    cli: (...args) => run(process.execPath, [ENGINE, ...args], { cwd: dir, env: host.env }),
    /** The same through the alias. */
    alias: (...args) => run('git', ['local-ci', ...args], { cwd: dir, env: host.env }),
    status: async () => JSON.parse((await self.cli('status', '--json')).stdout),
    /** Waits for the CI to have tested this commit and stopped. */
    async tested(sha = git('rev-parse', 'HEAD')) {
      const file = join(self.state, 'state.json');
      for (let i = 0; i < 1200; i++) {
        const now = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
        if (now.tested === sha && !now.running && !existsSync(join(self.state, 'runner.lock'))) return self.status();
        await sleep(100);
      }
      const log = join(self.state, 'runner.log');
      throw new Error(`${sha} was not tested: ${JSON.stringify(await self.status())} ${existsSync(log) ? readFileSync(log, 'utf8') : ''}`);
    },
    history: () => JSON.parse(readFileSync(join(self.state, 'history.json'), 'utf8')),
  };
  git('init', '-q', '-b', 'main');
  self.commit({ 'runner.mjs': RUNNER, 'test/a.test.js': '', 'test/b.test.js': '', 'src/a.js': '', '.gitattributes': '* -text\n', ...(config && { 'local-ci.json': config }), ...files }, 'start');
  return self;
}

export function run(program, args, options) {
  return new Promise((done) => {
    execFile(program, args, { ...options, encoding: 'utf8', windowsHide: true }, (error, stdout, stderr) =>
      done({ status: error ? (error.code ?? 1) : 0, stdout, stderr }));
  });
}
