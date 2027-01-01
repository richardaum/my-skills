// The engine calling itself: processes that outlive whoever started them.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { detachedEnv } from './git.mjs';
import { home } from './store.mjs';

/** The real path, even when the skill is reached through a link. */
export const ENGINE = fileURLToPath(new URL('local-ci.mjs', import.meta.url));

/**
 * On Windows a detached process is born without a console: each command it opens needs `windowsHide`. It sits in the
 * CI's own folder, so that it doesn't keep a project from being moved or deleted.
 */
export function release(...args) {
  mkdirSync(home(), { recursive: true });
  const env = { ...detachedEnv(), LOCAL_CI_HOME: home() };
  spawn(process.execPath, [ENGINE, ...args], { cwd: home(), env, detached: true, stdio: 'ignore', windowsHide: true }).unref();
}
