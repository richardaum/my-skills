// The CI's own worktree. The mark lives in its `.git`: without it, the CI changes no folder.
import { execFileSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { commonDir, detachedEnv, git, tryGit } from './git.mjs';
import { readJson, writeInstalled, writeJson } from './store.mjs';

/** The project's post-checkout is for people, not for the CI's own checkouts. */
export const WITHOUT_HOOKS = ['-c', 'core.hooksPath=/dev/null'];

const markPath = (worktree) => {
  const own = tryGit(worktree, 'rev-parse', '--absolute-git-dir');
  return own === undefined ? undefined : join(own, 'local-ci-worktree.json');
};

/** Marked, and by this clone: a copied folder keeps pointing at the original's worktree. */
export function isOurs(dir, worktree) {
  const mark = existsSync(worktree) ? markPath(worktree) : undefined;
  return mark !== undefined && readJson(mark) !== undefined && commonDir(worktree) === dirname(dir);
}

/** How to call Orca, or `undefined`. On Linux `orca` is usually the screen reader, so it only counts from inside Orca. */
export function orca(env = process.env) {
  if (env.LOCAL_CI_ORCA === 'off') return undefined;
  if (env.LOCAL_CI_ORCA) return [process.execPath, env.LOCAL_CI_ORCA];
  const name = process.platform === 'win32' ? 'orca.exe' : 'orca';
  if (process.platform === 'linux' && !Object.keys(env).some((key) => key.startsWith('ORCA_'))) return undefined;
  const path = env.PATH ?? env.Path ?? '';
  const folder = path.split(delimiter).find((one) => one && existsSync(join(one, name)));
  return folder === undefined ? undefined : [join(folder, name)];
}

export function callOrca(command, args) {
  const [program, ...first] = command;
  return execFileSync(program, [...first, ...args], { encoding: 'utf8', windowsHide: true, timeout: 60_000, env: detachedEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
}

function createInOrca(command, { root, branch }) {
  const args = ['worktree', 'create', '--repo', `path:${root}`, '--name', 'ci', '--base-branch', branch, '--no-parent', '--setup', 'skip', '--json'];
  const { path } = JSON.parse(callOrca(command, args)).result.worktree;
  // Orca makes a branch for it, that the CI doesn't use
  const made = tryGit(path, 'branch', '--show-current');
  return { worktree: path, orca: true, ...(made && { madeBranch: made }) };
}

function createWithGit({ root, main }) {
  let path = `${main}-ci`;
  for (let n = 2; existsSync(path); n++) path = `${main}-ci-${n}`;
  git(root, 'worktree', 'prune');
  git(root, ...WITHOUT_HOOKS, 'worktree', 'add', '--quiet', '--detach', path);
  return { worktree: path, orca: false };
}

function create(installed) {
  const command = installed.useOrca ? orca() : undefined;
  if (command !== undefined) {
    try {
      return createInOrca(command, installed);
    } catch {
      // Orca doesn't know this project, or isn't open
    }
  }
  return createWithGit(installed);
}

/** The path of the CI's worktree, made again if someone deleted it. */
export function ensureWorktree(dir, installed) {
  if (installed.worktree && existsSync(installed.worktree)) {
    if (!isOurs(dir, installed.worktree)) throw new Error(`${installed.worktree} is not the CI's worktree: move it away, or run \`git local-ci uninstall\` and install again`);
    return installed.worktree;
  }
  Object.assign(installed, { madeBranch: undefined }, create(installed));
  git(installed.worktree, ...WITHOUT_HOOKS, 'checkout', '--quiet', '--detach');
  writeJson(markPath(installed.worktree), { since: new Date().toISOString() });
  writeInstalled(dir, installed);
  return installed.worktree;
}

/** Removes it and says what happened: `'removed'`, `'missing'` or `'kept'` (not ours). */
export function removeWorktree(dir, { root, worktree, orca: inOrca, madeBranch }) {
  if (!worktree || !existsSync(worktree)) {
    tryGit(root, 'worktree', 'prune');
    return 'missing';
  }
  if (!isOurs(dir, worktree)) return 'kept';
  const command = inOrca ? orca() : undefined;
  if (command !== undefined) {
    try {
      callOrca(command, ['worktree', 'rm', '--worktree', `path:${worktree}`, '--force']);
    } catch {
      // git finishes it
    }
  }
  if (existsSync(worktree)) tryGit(root, 'worktree', 'remove', '--force', worktree);
  // git gives up on a file that is still open; what it leaves is a folder without `.git`
  if (existsSync(worktree)) rmSync(worktree, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  tryGit(root, 'worktree', 'prune');
  // only if nobody committed there
  if (madeBranch) tryGit(root, 'branch', '-d', madeBranch);
  return 'removed';
}
