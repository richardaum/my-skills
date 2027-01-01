// What the CI keeps: per clone in `<git-common-dir>/local-ci/`, and per machine in `~/.local-ci/`.
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync, appendFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { commonDir } from './git.mjs';
import { busy } from './lock.mjs';

export const home = () => resolve(process.env.LOCAL_CI_HOME || join(homedir(), '.local-ci'));

export const stateDir = (cwd) => {
  const common = commonDir(cwd);
  return common === undefined ? undefined : join(common, 'local-ci');
};

export function readText(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return undefined;
    throw error;
  }
}

/** Written beside and renamed: whoever reads never sees half a file. */
export function write(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.${process.pid}`;
  writeFileSync(temp, text);
  for (let attempt = 0; ; attempt++) {
    try {
      return renameSync(temp, path);
    } catch (error) {
      // on Windows an antivirus may be holding the old one for a moment
      if (attempt === 20 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
}

export function readJson(path) {
  const text = readText(path);
  return text === undefined ? undefined : JSON.parse(text);
}

export const writeJson = (path, value) => write(path, JSON.stringify(value, null, 2));

/** What `install` decided in this clone: branch, worktree, hooks. `undefined`: not installed. */
export const readInstalled = (dir) => (dir === undefined ? undefined : readJson(join(dir, 'installed.json')));
export const writeInstalled = (dir, value) => writeJson(join(dir, 'installed.json'), value);

export const readState = (dir) => readJson(join(dir, 'state.json')) ?? { failures: [], flaky: {}, jobs: {} };
export const writeState = (dir, state) => writeJson(join(dir, 'state.json'), state);

export const readPending = (dir) => readText(join(dir, 'pending'))?.trim() || undefined;
export const writePending = (dir, sha) => write(join(dir, 'pending'), sha);
export function dropPending(dir, sha) {
  if (readPending(dir) === sha) rmSync(join(dir, 'pending'), { force: true });
}

export const runnerLock = (dir) => join(dir, 'runner.lock');
export const turnLock = () => join(home(), 'turn.lock');
export const runnerBusy = (dir) => busy(runnerLock(dir));

const WEEK = 7 * 24 * 60 * 60 * 1000;

export const readHistory = (dir) => readJson(join(dir, 'history.json')) ?? [];

/** Adds the round and discards, with its log, what is older than 7 days. */
export function addHistory(dir, entry, now = Date.now()) {
  const all = [...readHistory(dir), entry];
  const recent = all.filter((item) => now - item.startedAt < WEEK);
  for (const old of all) if (!recent.includes(old)) rmSync(old.log, { force: true });
  writeJson(join(dir, 'history.json'), recent);
}

export function note(dir, text) {
  try {
    mkdirSync(dir, { recursive: true });
    appendFileSync(join(dir, 'runner.log'), `${new Date().toISOString()} ${text}\n`);
  } catch {
    // nowhere to write it down
  }
}

const projectsDir = () => join(home(), 'projects');

/** The installed projects, each with the id that is its address on the page. */
export function projects() {
  let names = [];
  try {
    names = readdirSync(projectsDir()).filter((name) => name.endsWith('.json'));
  } catch {
    // none installed yet
  }
  return names
    .map((name) => ({ id: basename(name, '.json'), ...readJson(join(projectsDir(), name)) }))
    .filter(({ dir }) => readInstalled(dir) !== undefined)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export const register = (id, project) => writeJson(join(projectsDir(), `${id}.json`), project);
export const unregister = (id) => rmSync(join(projectsDir(), `${id}.json`), { force: true });
