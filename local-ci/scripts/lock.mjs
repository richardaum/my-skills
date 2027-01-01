// A lock that is a file: whoever holds it writes down who they are and touches it every few seconds.
import { linkSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const BEAT = 5000;
const FRESH = 20_000;
/** Looks without a beat, one per second, before the holder counts as gone. Counted, not timed: the computer may have slept. */
const LOOKS = 30;

/** Who holds it: `{ pid, token, mtimeMs, ... }`. `undefined` when it is free. */
export function holder(path) {
  try {
    const { mtimeMs } = statSync(path);
    const text = readFileSync(path, 'utf8');
    // empty: it was created this instant
    return { ...(text && JSON.parse(text)), mtimeMs };
  } catch {
    return undefined;
  }
}

function alive({ pid }) {
  if (pid === undefined) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

const fresh = ({ mtimeMs }) => Date.now() - mtimeMs < FRESH;

/** Whether someone is working behind this lock right now. */
export function busy(path) {
  const found = holder(path);
  return found !== undefined && alive(found) && fresh(found);
}

function create(path, body) {
  mkdirSync(dirname(path), { recursive: true });
  try {
    writeFileSync(path, body, { flag: 'wx' });
    return true;
  } catch (error) {
    // on Windows, a file being deleted answers EPERM for an instant
    if (['EEXIST', 'EPERM', 'EACCES', 'EBUSY'].includes(error.code)) return false;
    throw error;
  }
}

// only the lock that was seen dead goes: another process may have taken the place in the meantime
function evict(path, seen) {
  const aside = `${path}.${randomUUID()}`;
  try {
    renameSync(path, aside);
    if (holder(aside)?.token !== seen.token) linkSync(aside, path);
  } catch {
    // someone else got here first
  }
  rmSync(aside, { force: true });
}

function hold(path, token) {
  const beat = setInterval(() => {
    try {
      utimesSync(path, new Date(), new Date());
    } catch {
      // the folder went away: the round will say so
    }
  }, BEAT);
  beat.unref();
  return () => {
    clearInterval(beat);
    if (holder(path)?.token === token) rmSync(path, { force: true });
  };
}

/** Returns the function that lets go. Without `wait`, `undefined` when someone is at work behind it. */
export async function lock(path, info = {}, { wait = false, poll = 1000 } = {}) {
  const token = randomUUID();
  const body = JSON.stringify({ pid: process.pid, token, ...info });
  let last;
  let looks = 0;
  for (;;) {
    if (create(path, body)) return hold(path, token);
    const found = holder(path);
    if (found === undefined) {
      await sleep(20);
      continue;
    }
    const same = found.token === last?.token && found.mtimeMs === last.mtimeMs;
    looks = same ? looks + 1 : 0;
    last = found;
    if (!alive(found) || looks > LOOKS) evict(path, found);
    else if (!wait && fresh(found)) return undefined;
    else await sleep(poll);
  }
}
