// What `git local-ci status` says.
import { short, tryGit } from './git.mjs';
import { holder } from './lock.mjs';
import { address } from './open.mjs';
import * as store from './store.mjs';
import { ago, span, words } from './text.mjs';

/** Flaky twice stops being bad luck. */
export const toFix = ({ flaky }) => Object.keys(flaky).filter((file) => flaky[file] >= 2);

/** Everything about this clone, for `--json`. `undefined` when the CI isn't installed in it. */
export function readStatus(dir) {
  const installed = store.readInstalled(dir);
  if (installed === undefined) return undefined;
  const { running, ...state } = store.readState(dir);
  const busy = store.runnerBusy(dir);
  const pending = store.readPending(dir) ?? null;
  const head = tryGit(dir, 'rev-parse', '--verify', '--quiet', `refs/heads/${installed.branch}`) ?? null;
  return {
    project: installed.name,
    branch: installed.branch,
    head,
    busy,
    pid: busy ? holder(store.runnerLock(dir))?.pid : undefined,
    running: busy && running ? { sha: running.sha, since: running.since, number: running.number } : undefined,
    pending,
    ...state,
    worktree: installed.worktree,
  };
}

function last({ tested, result, failures, testedAt, branch }, now) {
  if (tested === undefined) return undefined;
  const why = result === 'red' ? `: ${failures.join(', ')}` : '';
  return `${result === 'green' ? '✓' : '✗'} ${branch} ${short(tested)}, ${ago(now - testedAt)}${why}`;
}

export function statusLine(status, now = Date.now()) {
  const say = words.line;
  const before = last(status, now);
  const earlier = before === undefined ? '' : say.before(before);
  if (status.running) return say.running(short(status.running.sha), span(now - status.running.since)) + earlier;
  if (status.busy && status.pending) {
    const turn = holder(store.turnLock())?.project;
    return say.queued(short(status.pending), turn === status.project ? undefined : turn) + earlier;
  }
  const fix = toFix(status);
  const untested = status.head && status.head !== status.tested ? say.untested(short(status.head)) : '';
  return `${before === undefined ? say.none : `CI ${before}`}${fix.length === 0 ? '' : say.fix(fix.join(', '))}${untested}`;
}

export async function details(dir, status) {
  const say = words.detail;
  const lines = [];
  if (status.green && status.result === 'red') lines.push(`${say.green}: ${short(status.green)}`);
  if (status.result === 'red' && status.range) lines.push(say.range(status.range.commits, short(status.range.from)));
  const jobs = Object.entries(status.jobs ?? {}).map(([name, { result }]) => `${name} ${result === 'passed' ? '✓' : '✗'}`);
  if (jobs.length > 0) lines.push(`${say.jobs}: ${jobs.join(', ')}`);
  if (status.durationMs !== undefined) lines.push(`${say.took}: ${span(status.durationMs)}`);
  for (const [file, count] of Object.entries(status.flaky)) lines.push(`${say.flaky} ${count}x: ${file}`);
  if (status.log) lines.push(`${say.log}: ${status.log}`);
  const page = await address();
  lines.push(page === undefined ? say.pageOff : `${say.page}: ${page}/${store.readInstalled(dir).id}/`, `${say.worktree}: ${status.worktree}`);
  return lines;
}
