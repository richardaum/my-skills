// The git hooks, beside the ones the project already has. Nobody's hook is overwritten, and each way in has its way out.
//
//   block    a few marked lines at the top of a shell hook that isn't in git, or a new file
//   aside    the hook is in another language (or is a link): it is renamed, and ours calls it
//   folder   the folder belongs to everyone (versioned hook, or a folder outside the project): core.hooksPath of this clone
//            goes to a folder of the CI, whose hooks call the original ones
import { chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { git, tryGit } from './git.mjs';

const EVENTS = ['post-commit', 'post-merge'];
const START = '# >>> local-ci';
const END = '# <<< local-ci';
const CALL = `if d=$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null) && [ -f "$d/local-ci/hook" ]; then (. "$d/local-ci/hook") </dev/null >/dev/null 2>&1 || :; fi`;
const BLOCK = `${START}\n${CALL}\n${END}\n`;
const CREATED = `#!/bin/sh\n${BLOCK}`;
const ASIDE = '.before-local-ci';
// what the folder's hooks stand for; the ones that change how git works just by existing only when the project has them
const COMMON = ['applypatch-msg', 'pre-applypatch', 'post-applypatch', 'pre-commit', 'pre-merge-commit', 'prepare-commit-msg', 'commit-msg', 'pre-rebase', 'post-checkout', 'post-rewrite', 'pre-push', 'pre-auto-gc'];

const posix = (path) => path.replaceAll('\\', '/');
const quote = (text) => `'${text.replaceAll("'", String.raw`'\''`)}'`;
// byte by byte, so that what leaves is exactly what came in
const read = (path) => readFileSync(path, 'latin1');
const save = (path, text) => writeFileSync(path, text, 'latin1');

const exists = (path) => lstatSync(path, { throwIfNoEntry: false }) !== undefined;

function isShell(path) {
  const stat = lstatSync(path);
  if (!stat.isFile()) return false;
  // one that isn't executable is off, and must stay off
  if (process.platform !== 'win32' && (stat.mode & 0o111) === 0) return false;
  const text = read(path);
  if (text.includes('\0')) return false;
  return text.startsWith('#!') ? /^#!.*\b(ba|da|z|k|a)?sh\b.*\n/.test(text) : true;
}

const withoutBlock = (text) => {
  const from = text.indexOf(START);
  const to = text.indexOf(END);
  return from === -1 || to === -1 ? text : text.slice(0, from) + text.slice(to + END.length + 1);
};

function addTo(path) {
  if (!exists(path)) {
    mkdirSync(dirname(path), { recursive: true });
    save(path, CREATED);
    chmodSync(path, 0o755);
    return;
  }
  if (isShell(path)) {
    const text = withoutBlock(read(path));
    const line = text.startsWith('#!') ? text.indexOf('\n') + 1 : 0;
    save(path, text.slice(0, line) + BLOCK + text.slice(line));
    return;
  }
  renameSync(path, path + ASIDE);
  const name = posix(path).split('/').at(-1);
  save(path, `#!/bin/sh\n${BLOCK}o="$(dirname "$0")/${name}${ASIDE}"\n[ -x "$o" ] && exec "$o" "$@"\nexit 0\n`);
  chmodSync(path, 0o755);
}

function takeFrom(path) {
  if (!exists(path) || !lstatSync(path).isFile()) return;
  const text = read(path);
  if (!text.includes(START)) return;
  if (exists(path + ASIDE)) renameSync(path + ASIDE, path);
  else if (text === CREATED) rmSync(path);
  else save(path, withoutBlock(text));
}

const local = (root) => tryGit(root, 'config', '--local', '--get', 'core.hooksPath');
const ownFolder = (dir) => posix(join(dir, 'hooks'));

/** Where git looks for hooks in this clone, as it is written and as a full path. */
function folderOf(root, common) {
  const written = tryGit(root, 'config', '--type=path', '--get', 'core.hooksPath');
  return written ? { written, path: resolve(root, written) } : { path: join(common, 'hooks') };
}

const inside = (folder, parent) => {
  const path = relative(parent, folder);
  return !path.startsWith('..') && !isAbsolute(path);
};
const ignored = (root, path) => tryGit(root, 'check-ignore', '-q', '--', path) !== undefined;
const tracked = (root, path) => tryGit(root, 'ls-files', '--error-unmatch', '--', path) !== undefined;

const excludePath = (root) => git(root, 'rev-parse', '--path-format=absolute', '--git-path', 'info/exclude');

/** A hook beside versioned ones belongs to this clone only. */
function exclude(root, paths) {
  const file = excludePath(root);
  const text = exists(file) ? read(file) : '';
  const lines = paths.map((path) => `/${posix(relative(root, path))}`).filter((line) => !text.split('\n').includes(line));
  if (lines.length === 0) return;
  mkdirSync(dirname(file), { recursive: true });
  save(file, `${text}${START}\n${lines.join('\n')}\n${END}\n`);
}

function installFolder(root, dir, { written, path }) {
  const folder = ownFolder(dir);
  const previous = local(root) ?? null;
  const names = new Set([...EVENTS, ...COMMON]);
  if (existsSync(path)) for (const name of readdirSync(path)) if (/^[a-z][a-z-]+$/.test(name)) names.add(name);
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  for (const name of names) {
    const original = `o=${quote(posix(written))}/${name}\n[ -x "$o" ] && exec "$o" "$@"\nexit 0\n`;
    save(join(folder, name), `#!/bin/sh\n${EVENTS.includes(name) ? BLOCK : ''}# the project's own hook\n${Buffer.from(original, 'utf8').toString('latin1')}`);
    chmodSync(join(folder, name), 0o755);
  }
  git(root, 'config', '--local', 'core.hooksPath', folder);
  return { way: 'folder', previous };
}

/** Puts the hooks in and returns how, for `removeHooks`. Running it again changes nothing. */
export function installHooks(root, dir, before) {
  const common = dirname(dir);
  // from scratch: the project may have changed its hooks tool since the last time
  removeHooks(root, dir, before);
  const where = folderOf(root, common);
  const files = EVENTS.map((name) => join(where.path, name));
  const husky = posix(where.path).endsWith('.husky/_');
  if (husky) {
    // husky rewrites `_` on every install of the packages, and calls what is in `.husky`
    const own = EVENTS.map((name) => join(dirname(where.path), name));
    if (!own.some((path) => tracked(root, path))) return beside(root, own);
  }
  if (inside(where.path, common) || (inside(where.path, root) && ignored(root, files[0]))) {
    files.forEach(addTo);
    return { way: 'files', files };
  }
  if (inside(where.path, root) && !files.some((path) => tracked(root, path) || (exists(path) && !read(path).includes(START)))) return beside(root, files);
  return installFolder(root, dir, where);
}

function beside(root, files) {
  exclude(root, files);
  files.forEach(addTo);
  return { way: 'files', files, excluded: true };
}

function restoreFolder(root, { previous }) {
  if (previous === null) tryGit(root, 'config', '--local', '--unset', 'core.hooksPath');
  else git(root, 'config', '--local', 'core.hooksPath', previous);
}

export function removeHooks(root, dir, hooks) {
  if (hooks?.way === 'folder' && local(root) === ownFolder(dir)) restoreFolder(root, hooks);
  hooks?.files?.forEach(takeFrom);
  if (hooks?.excluded) {
    const file = excludePath(root);
    if (exists(file)) save(file, withoutBlock(read(file)));
  }
}

/** Whether a commit here still reaches the CI: another tool may have written its hooks again. */
export function hooksInPlace(root, dir, hooks) {
  if (hooks === undefined) return false;
  if (hooks.way === 'folder') return local(root) === ownFolder(dir) && existsSync(join(dir, 'hooks', EVENTS[0]));
  const husky = posix(hooks.files[0]).endsWith('/.husky/post-commit');
  const where = folderOf(root, dirname(dir)).path;
  const called = posix(dirname(hooks.files[0])).toLowerCase() === posix(husky ? dirname(where) : where).toLowerCase();
  return called && hooks.files.every((path) => exists(path) && read(path).includes(START));
}
