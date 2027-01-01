// git, and the environment each process of the CI gets.
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';

// what git puts in the environment of a hook, and would send the commands to the wrong repository
const GIT_LOCAL = /^GIT_(ALTERNATE_OBJECT_DIRECTORIES|COMMON_DIR|CONFIG|CONFIG_COUNT|CONFIG_PARAMETERS|DIR|GRAFT_FILE|IMPLICIT_WORK_TREE|INDEX_FILE|NO_REPLACE_OBJECTS|OBJECT_DIRECTORY|PREFIX|REPLACE_REF_BASE|SHALLOW_FILE|WORK_TREE|EDITOR|REFLOG_ACTION)$/;
// what the terminal that committed carries: agents and colors change what the test tools print
const INHERITED = /^(npm_|ORCA_|CLAUDE|CODEX_|AI_AGENT$|CI$|FORCE_COLOR$|NODE_TEST_CONTEXT$|INIT_CWD$)/i;

const without = (env, pattern) => Object.fromEntries(Object.entries(env).filter(([name]) => !pattern.test(name)));

export const withoutGitEnv = (env) => without(env, GIT_LOCAL);

/** For the processes of the CI that outlive whoever committed. */
export const detachedEnv = (env = process.env) => without(withoutGitEnv(env), INHERITED);

/** For the project's own commands. HUSKY and the other one: installing packages in the CI's worktree must not rewrite the hooks. */
export const jobEnv = () => ({
  ...without(detachedEnv(), /^LOCAL_CI/),
  CI: 'true',
  LOCAL_CI: '1',
  HUSKY: '0',
  SKIP_INSTALL_SIMPLE_GIT_HOOKS: '1',
});

export function git(cwd, ...args) {
  const options = { cwd, env: withoutGitEnv(process.env), encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 28 };
  return execFileSync('git', args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

/** The same, or `undefined` when git refuses. */
export function tryGit(cwd, ...args) {
  try {
    return git(cwd, ...args);
  } catch {
    return undefined;
  }
}

/** The `.git` every worktree of the clone shares. */
export const commonDir = (cwd) => {
  const path = tryGit(cwd, 'rev-parse', '--path-format=absolute', '--git-common-dir');
  return path === undefined ? undefined : realpathSync.native(path);
};

export const short = (sha = '') => sha.slice(0, 7);
