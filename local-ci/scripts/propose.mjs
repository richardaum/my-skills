// Proposes `local-ci.json` from what the project has. It is a draft: whoever installs reads it and proves each command.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tryGit } from './git.mjs';
import { readText } from './store.mjs';

const MANAGERS = [
  { lock: 'pnpm-lock.yaml', setup: 'pnpm install --frozen-lockfile', run: 'pnpm', exec: 'pnpm exec' },
  { lock: 'yarn.lock', setup: 'yarn install --frozen-lockfile', run: 'yarn', exec: 'yarn' },
  { lock: 'bun.lock', setup: 'bun install --frozen-lockfile', run: 'bun run', exec: 'bunx' },
  { lock: 'bun.lockb', setup: 'bun install --frozen-lockfile', run: 'bun run', exec: 'bunx' },
  { lock: 'package-lock.json', setup: 'npm ci', run: 'npm run', exec: 'npx' },
];
const NO_LOCK = { setup: 'npm install', run: 'npm run', exec: 'npx' };

// from the quickest to the slowest, with the names projects give them
const KINDS = [
  ['lint', /^lint(:(ci|check|js|ts))?$/],
  ['format', /^(format|fmt|prettier):?(check|ci)$|^check:?format$/],
  ['types', /^(type-?check|types|tsc|check:?types|check-types)(:ci)?$/],
  ['check', /^check$/],
  ['test', /^(test|test:(unit|run|ci|all)|unit)$/],
  ['build', /^build$/],
  ['e2e', /^(e2e|test:?e2e|e2e:(run|ci)|playwright)$/],
];

const WATCHES = /--watch(?!=false)|\bwatch\b/;

function retryFor(script, exec) {
  // after another command, repeating only the file would hide the rest
  if (/&&|;|\|/.test(script)) return undefined;
  if (/\bplaywright\b/.test(script)) return `${exec} playwright test {file}`;
  if (/\bvitest\b/.test(script)) return `${exec} vitest run {file}`;
  if (/\bjest\b/.test(script)) return `${exec} jest {file}`;
  return undefined;
}

function node(root, notes) {
  const source = readText(join(root, 'package.json'));
  if (source === undefined) return undefined;
  const pkg = JSON.parse(source);
  const manager = MANAGERS.find(({ lock }) => existsSync(join(root, lock))) ?? NO_LOCK;
  const yarnNew = manager.run === 'yarn' && existsSync(join(root, '.yarnrc.yml'));
  const has = ['dependencies', 'devDependencies', 'optionalDependencies', 'workspaces'].some((name) => Object.keys(pkg[name] ?? {}).length > 0);
  const scripts = Object.entries(pkg.scripts ?? {}).filter(([, script]) => !/no test specified/.test(script));
  const jobs = [];
  for (const [kind, pattern] of KINDS) {
    const found = scripts.filter(([name]) => pattern.test(name));
    // `test:ci` exists because `test` isn't made for this
    const [name, script] = found.find(([one]) => /:(ci|run|check)$/.test(one)) ?? found[0] ?? [];
    if (name === undefined) continue;
    if (WATCHES.test(script)) notes.push(`script "${name}" seems to watch files and never end: find the variant that runs once`);
    if (/--fix|--write/.test(script)) notes.push(`script "${name}" changes files: the CI needs the variant that only checks`);
    const retry = retryFor(script, manager.exec);
    jobs.push({ kind, name, run: `${manager.run} ${name}`, ...(retry && { retry }) });
  }
  const composed = scripts.find(([name, script]) => name === 'check' && /&&|run-[sp]|turbo|concurrently/.test(script));
  if (composed && jobs.length > 1) notes.push('script "check" runs other scripts: keep it or them, not both');
  if (manager === NO_LOCK && has) notes.push('there is no lockfile: `npm install` may bring other versions each time');
  return { setup: has ? (yarnNew ? 'yarn install --immutable' : manager.setup) : undefined, jobs };
}

const works = (program) => spawnSync(program, ['--version'], { windowsHide: true, stdio: 'ignore' }).status === 0;

function hasTests(root, pattern) {
  const files = tryGit(root, 'ls-files', '--cached', '--others', '--exclude-standard')?.split('\n') ?? [];
  return files.some((file) => pattern.test(file));
}

function python(root, notes) {
  const project = readText(join(root, 'pyproject.toml'));
  const requirements = readdirSync(root).filter((name) => /^requirements.*\.txt$/.test(name));
  if (project === undefined && requirements.length === 0 && !existsSync(join(root, 'setup.py'))) return undefined;
  const everything = [project ?? '', ...requirements.map((name) => readText(join(root, name)))].join('\n');
  let prefix = '';
  let setup;
  if (existsSync(join(root, 'uv.lock'))) [setup, prefix] = ['uv sync --frozen', 'uv run '];
  else if (existsSync(join(root, 'poetry.lock'))) [setup, prefix] = ['poetry install', 'poetry run '];
  else {
    const program = works('python') ? 'python' : 'python3';
    const packages = requirements.map((name) => `-r ${name}`);
    if (/^\[build-system\]/m.test(project ?? '') || existsSync(join(root, 'setup.py'))) {
      const extra = /^\[project\.optional-dependencies\][^[]*?^(test|tests|dev)\s*=/m.exec(project ?? '')?.[1];
      packages.push(extra ? `-e .[${extra}]` : '-e .');
    }
    if (!/\bpytest\b/.test(everything) && hasTests(root, /(^|\/)(test_[^/]+|[^/]+_test)\.py$/)) packages.push('pytest');
    // the second time, `python` is already the one inside `.venv`: it can't make itself again
    setup = `${program} -c "import sys, venv; sys.prefix == sys.base_prefix and venv.create('.venv', with_pip=True)" && ${program} -m pip install --quiet ${packages.join(' ')}`;
    prefix = `${program} -m `;
    notes.push('the setup makes `.venv` inside the CI worktree, and every job finds its programs first: `python` in a job is that one');
  }
  const jobs = [];
  if (/\bruff\b/.test(everything)) jobs.push({ kind: 'lint', name: 'lint', run: `${prefix}ruff check .` });
  if (/\bmypy\b/.test(everything)) jobs.push({ kind: 'types', name: 'types', run: `${prefix}mypy .` });
  if (hasTests(root, /(^|\/)(test_[^/]+|[^/]+_test)\.py$/)) jobs.push({ kind: 'test', name: 'test', run: `${prefix}pytest`, retry: `${prefix}pytest {file}` });
  return { setup, jobs };
}

const cargo = (root) =>
  existsSync(join(root, 'Cargo.toml')) ? { jobs: [{ kind: 'lint', name: 'clippy', run: 'cargo clippy --all-targets -- -D warnings' }, { kind: 'test', name: 'cargo test', run: 'cargo test --workspace' }] } : undefined;

const go = (root) =>
  existsSync(join(root, 'go.mod')) ? { jobs: [{ kind: 'lint', name: 'go vet', run: 'go vet ./...' }, { kind: 'build', name: 'go build', run: 'go build ./...' }, ...(hasTests(root, /_test\.go$/) ? [{ kind: 'test', name: 'go test', run: 'go test ./...' }] : [])] } : undefined;

function make(root) {
  const source = ['Makefile', 'makefile', 'GNUmakefile'].map((name) => readText(join(root, name))).find((text) => text !== undefined);
  if (source === undefined) return undefined;
  const targets = [...source.matchAll(/^([A-Za-z][\w-]*)\s*:(?!=)/gm)].map((match) => match[1]);
  const jobs = ['lint', 'typecheck', 'check', 'test', 'build'].filter((name) => targets.includes(name));
  return jobs.length === 0 ? undefined : { jobs: jobs.map((name) => ({ kind: name === 'typecheck' ? 'types' : name, name: `make ${name}`, run: `make ${name}` })) };
}

function branchOf(root, notes) {
  const remote = tryGit(root, 'symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD')?.replace(/^origin\//, '');
  const exists = (name) => tryGit(root, 'rev-parse', '--verify', '--quiet', `refs/heads/${name}`);
  const found = [remote, 'main', 'master', tryGit(root, 'branch', '--show-current')].filter(Boolean).find(exists);
  if (found === undefined) notes.push('no branch has a commit yet: the CI needs one before installing');
  return found ?? 'main';
}

// outside git, and no command of the project reads it: folders, logs, caches, settings of editors and agents
const LEFTOVER = /\/$|\.(log|pyc|tsbuildinfo|swp|bak|tmp)$|(^|\/)(\.DS_Store|Thumbs\.db|\.eslintcache|\.coverage)$|(^|\/)\.(claude|vscode|idea|cursor)\//;

/** `{ config, notes, missing }`. `config.jobs` is empty when nothing that can be run was found. */
export function propose(root) {
  const notes = [];
  const tools = [node(root, notes), python(root, notes), cargo(root), go(root)].filter(Boolean);
  // a Makefile usually calls the tools already found
  if (tools.every(({ jobs }) => jobs.length === 0)) tools.push(...[make(root)].filter(Boolean));
  const jobs = tools.flatMap((tool) => tool.jobs);
  const setups = tools.map((tool) => tool.setup).filter(Boolean);
  const kinds = new Set(jobs.map((job) => job.kind));
  const missing = [
    !kinds.has('test') && !kinds.has('e2e') && !kinds.has('check') && 'tests',
    !kinds.has('lint') && !kinds.has('check') && 'lint',
  ].filter(Boolean);
  const names = new Set();
  for (const job of jobs) {
    delete job.kind;
    while (names.has(job.name)) job.name += ' 2';
    names.add(job.name);
  }
  const ignored = tryGit(root, 'ls-files', '--others', '--ignored', '--exclude-standard', '--directory')?.split('\n').filter((name) => name !== '' && !LEFTOVER.test(name)) ?? [];
  if (ignored.length > 0) notes.push(`outside git: ${ignored.join(', ')}. If a command needs one of them, name it in "copy"`);
  return { config: { branch: branchOf(root, notes), ...(setups.length > 0 && { setup: setups.join(' && ') }), jobs }, notes, missing };
}
