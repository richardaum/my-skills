// Installing and uninstalling the CI in a clone. Both can run again at any time.
import { createHash } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { writeSection } from './agents.mjs';
import { FILE, parseConfig } from './config.mjs';
import { ENGINE, release } from './engine.mjs';
import { commonDir, git, tryGit } from './git.mjs';
import { hooksInPlace, installHooks, removeHooks } from './hooks.mjs';
import { holder } from './lock.mjs';
import { unregisterClick } from './notify.mjs';
import { stopServer } from './open.mjs';
import { killTree } from './shell.mjs';
import * as store from './store.mjs';
import { ensureWorktree, removeWorktree } from './worktree.mjs';

const ALIAS = 'alias.local-ci';
const quote = (text) => `'${text.replaceAll('\\', '/').replaceAll("'", String.raw`'\''`)}'`;

const worktrees = (root) =>
  git(root, 'worktree', 'list', '--porcelain').split('\n\n').map((block) => ({
    path: /^worktree (.+)$/m.exec(block)?.[1],
    branch: /^branch refs\/heads\/(.+)$/m.exec(block)?.[1],
  }));

// inside one of the clone's worktrees, the engine is the one of the main folder: the others come and go
function engineFor(all) {
  const main = resolve(all[0].path);
  for (const { path } of all.slice(1)) {
    const inner = relative(resolve(path), ENGINE);
    if (!inner.startsWith('..') && resolve(path, inner) === ENGINE && existsSync(join(main, inner))) return join(main, inner);
  }
  return ENGINE;
}

// Two files that the alias and the hooks call, found from the git folder: moving the project doesn't break them. They know
// where the engine is, and the project's own hooks don't have to.
function writeLaunchers(dir, engine, branch) {
  const custom = process.env.LOCAL_CI_HOME ? `LOCAL_CI_HOME=${quote(process.env.LOCAL_CI_HOME)}\nexport LOCAL_CI_HOME\n` : '';
  const head = `#!/bin/sh\n# Written by \`local-ci install\`. The engine stays in the skill's folder.\n${custom}n=${quote(process.execPath)}\n[ -x "$n" ] || n=node\n`;
  store.write(join(dir, 'launch'), `${head}e=${quote(engine)}
if [ ! -f "$e" ]; then
  echo "local-ci: $e is gone. Install the local-ci skill again and run its install command." >&2
  exit 1
fi
exec "$n" "$e" "$@"
`);
  // one call to git, and nothing more on the other branches or on a detached head, like the one of the CI's worktree
  store.write(join(dir, 'hook'), `${head}e=${quote(join(dirname(engine), 'hook.mjs'))}
set -- $(git rev-parse HEAD --symbolic-full-name HEAD)
if [ "$2" = ${quote(`refs/heads/${branch}`)} ] && [ -f "$e" ]; then "$n" "$e" "$d/local-ci" "$1"; fi
`);
}

function setAlias(root) {
  const missing = 'echo "local-ci is not installed in this clone" >&2; exit 1';
  git(root, 'config', '--local', ALIAS, `!f() { l="$(git rev-parse --path-format=absolute --git-common-dir)/local-ci/launch"; [ -f "$l" ] || { ${missing}; }; sh "$l" "$@"; }; f`);
}

function identify(dir, name) {
  const slug = name.normalize('NFD').replaceAll(/\p{M}/gu, '').toLowerCase().replaceAll(/[^a-z0-9]+/g, '-').replaceAll(/^-|-$/g, '') || 'project';
  return `${slug}-${createHash('sha256').update(dir).digest('hex').slice(0, 4)}`;
}

/** The commit to test, or an error that says how to get one. */
export function headOf(root, branch) {
  const sha = tryGit(root, 'rev-parse', '--verify', '--quiet', `refs/heads/${branch}`);
  if (!sha) throw new Error(`there is no branch "${branch}" with a commit here: fix "branch" in ${FILE} or make the first commit`);
  return sha;
}

export function install(cwd, choices = {}) {
  const top = tryGit(cwd, 'rev-parse', '--show-toplevel');
  if (!top) throw new Error('this is not the folder of a git project');
  const all = worktrees(top);
  const source = store.readText(join(top, FILE));
  if (source === undefined) throw new Error(`${FILE} is missing: \`propose\` writes a first version`);
  const { branch } = parseConfig(source);
  const sha = headOf(top, branch);
  // the folder where the branch is: its hooks are the ones a commit runs, and the files to copy are there
  const root = resolve(all.find((one) => one.branch === branch)?.path ?? top);
  const dir = store.stateDir(root);
  const before = store.readInstalled(dir);
  const main = resolve(all[0].path);
  const name = basename(main);
  const id = identify(dir, name);
  const notify = choices.notify ?? before?.notify ?? true;
  const useOrca = choices.useOrca ?? before?.useOrca ?? true;
  const installed = { ...before, id, name, branch, root, main, notify, useOrca };

  store.write(join(dir, FILE), source);
  writeLaunchers(dir, engineFor(all), branch);
  const worktree = ensureWorktree(dir, installed);
  installed.hooks = installHooks(root, dir, before?.hooks);
  store.writeInstalled(dir, installed);
  setAlias(root);
  store.register(id, { name, dir });
  const section = writeSection(top, parseConfig(source));
  const { tested } = store.readState(dir);
  const started = tested !== sha || store.readPending(dir) !== undefined;
  if (started) queue(dir, sha);
  return { ...installed, dir, started, worktree, section, committed: tryGit(top, 'cat-file', '-e', `${sha}:${FILE}`) !== undefined };
}

export function queue(dir, sha) {
  store.writePending(dir, sha);
  release('execute', dir);
}

/** Puts the hooks back when another tool wrote over them. Returns whether it had to. */
export function repairHooks(dir) {
  const installed = store.readInstalled(dir);
  if (!existsSync(installed.root) || hooksInPlace(installed.root, dir, installed.hooks)) return false;
  store.writeInstalled(dir, { ...installed, hooks: installHooks(installed.root, dir, installed.hooks) });
  return true;
}

async function stopRunner(dir) {
  const found = holder(store.runnerLock(dir));
  if (found?.pid === undefined) return;
  // the runner opened everything else, so the tree goes with it
  if (process.platform === 'win32') killTree(found.pid);
  else {
    try {
      process.kill(found.pid, 'SIGTERM');
    } catch {
      // it had already ended
    }
  }
  await sleep(200);
  if (holder(store.turnLock())?.pid === found.pid) rmSync(store.turnLock(), { force: true });
}

export async function uninstall(cwd) {
  const common = commonDir(cwd);
  const dir = common === undefined ? undefined : join(common, 'local-ci');
  const installed = store.readInstalled(dir);
  if (installed === undefined) return undefined;
  const root = existsSync(installed.root) ? installed.root : dirname(common);
  // first what starts new rounds
  removeHooks(root, dir, installed.hooks);
  rmSync(join(dir, 'pending'), { force: true });
  await stopRunner(dir);
  const worktree = removeWorktree(dir, { ...installed, root });
  tryGit(root, 'config', '--local', '--unset', ALIAS);
  // a copied folder carries the id of the original
  if (store.projects().some((one) => one.id === installed.id && one.dir === dir)) store.unregister(installed.id);
  await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  if (store.projects().length === 0) {
    await stopServer();
    unregisterClick();
  }
  return { ...installed, outcome: worktree };
}
