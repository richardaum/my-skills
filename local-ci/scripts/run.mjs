// The runner: tests the pending commit in the CI's own worktree, one at a time on the whole machine, until none is left.
import { appendFileSync, copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { FILE, parseConfig } from './config.mjs';
import { evidence, excerpt, failedFiles, retryCommand } from './failures.mjs';
import { git, tryGit } from './git.mjs';
import { lock } from './lock.mjs';
import { publish } from './report.mjs';
import { ensureServer } from './open.mjs';
import { shell, stopCurrent } from './shell.mjs';
import * as store from './store.mjs';
import { words } from './text.mjs';
import { ensureWorktree, WITHOUT_HOOKS } from './worktree.mjs';

/** Repeating stops here: with this many files failing twice the round is red and the answer is already known. */
const CONFIRMED = 5;
const SUSPECTS = 20;

async function execute(round, job, { name, line, minutes }) {
  const started = Date.now();
  const log = (text) => appendFileSync(round.log, text);
  log(`\n$ ${line}\n`);
  const result = await shell(line, { cwd: round.worktree, minutes, onOutput: log });
  const ok = result.code === 0;
  const durationMs = Date.now() - started;
  job.steps.push({ name, ok, durationMs, log: excerpt(result.output, ok) });
  job.durationMs += durationMs;
  await round.progress();
  return { ...result, ok };
}

function startJob(round, name, status = 'running') {
  const job = { name, status, durationMs: 0, steps: [] };
  round.jobs.push(job);
  return job;
}

const red = (failure, output, reproduce) => ({ failures: [failure], unstable: [], evidence: [{ failure, log: evidence(output), reproduce }] });

/** Each file alone, until enough of them failed again; the rest counts as failed without a second chance. */
async function repeatFiles(round, job, config, files) {
  const outcome = { failures: [], unstable: [], evidence: [] };
  for (const file of files) {
    const line = retryCommand(config.retry, file);
    const again = outcome.failures.length < CONFIRMED ? await execute(round, job, { name: words.again(file), line, minutes: config.timeout }) : undefined;
    if (again?.ok) outcome.unstable.push(file);
    else {
      outcome.failures.push(file);
      outcome.evidence.push({ failure: file, log: again === undefined ? '' : evidence(again.output), reproduce: line });
    }
  }
  return outcome;
}

async function repeatJob(round, job, config, first) {
  const again = await execute(round, job, { name: words.again(config.name), line: config.run, minutes: config.timeout });
  if (again.ok) return { failures: [], unstable: first.files.length > 0 ? first.files : [config.name], evidence: [] };
  const { files } = failedFiles(again.output, round.tracked());
  if (files.length === 0) return red(config.name, again.output, config.run);
  const why = files.map((failure) => ({ failure, log: evidence(again.output), reproduce: config.retry ? retryCommand(config.retry, failure) : config.run }));
  return { failures: files, unstable: [], evidence: why };
}

async function runJob(round, config) {
  const job = startJob(round, config.name);
  await round.progress();
  const result = await execute(round, job, { name: config.run, line: config.run, minutes: config.timeout });
  let outcome = { failures: [], unstable: [], evidence: [] };
  if (result.late) outcome = red(config.name, result.output, config.run);
  else if (!result.ok) {
    const found = failedFiles(result.output, round.tracked());
    if (config.retry && found.complete && found.files.length > 0) {
      outcome = await repeatFiles(round, job, config, found.files);
      // the files may pass alone, and the limit of coverage is still not met
      if (found.beyond) {
        outcome.failures.push(config.name);
        outcome.evidence.push({ failure: config.name, log: evidence(result.output), reproduce: config.run });
      }
    } else outcome = await repeatJob(round, job, config, found);
  }
  job.status = outcome.failures.length === 0 ? 'passed' : 'failed';
  return outcome;
}

function needed(round, config, before) {
  const last = before.jobs?.[config.name];
  if (!config.when || last?.passed === undefined || last.result === 'failed') return true;
  // a commit that left the repository tells nothing
  return tryGit(round.worktree, 'diff', '--name-only', '--no-renames', last.passed, round.sha, '--', ...config.when, `:(top)${FILE}`) !== '';
}

function readConfig(round) {
  // until the file is committed, the one that was there when the CI was installed
  const source = tryGit(round.worktree, 'show', `${round.sha}:${FILE}`) ?? store.readText(join(round.dir, FILE));
  if (source === undefined) throw new Error(`${FILE} is not in this commit`);
  return parseConfig(source);
}

function copyFiles(round, names) {
  const copied = join(round.dir, 'copied.json');
  for (const name of store.readJson(copied) ?? []) if (!names.includes(name)) rmSync(join(round.worktree, name), { force: true });
  for (const name of names) {
    if (round.tracked().includes(name.replaceAll('\\', '/'))) throw new Error(`copy: ${name} is in git, so it is already in the worktree`);
    try {
      mkdirSync(dirname(join(round.worktree, name)), { recursive: true });
      copyFileSync(join(round.installed.root, name), join(round.worktree, name));
    } catch (error) {
      throw new Error(`copy: ${name} could not be copied from ${round.installed.root} (${error.code})`);
    }
  }
  store.writeJson(copied, names);
}

async function verify(round, before) {
  round.worktree = ensureWorktree(round.dir, round.installed);
  git(round.worktree, ...WITHOUT_HOOKS, 'checkout', '--quiet', '--detach', '--force', round.sha);
  git(round.worktree, 'clean', '-fdq');
  const config = readConfig(round);
  copyFiles(round, config.copy ?? []);
  if (config.setup) {
    const job = startJob(round, 'setup');
    await round.progress();
    const result = await execute(round, job, { name: config.setup, line: config.setup });
    job.status = result.ok ? 'passed' : 'failed';
    if (!result.ok) return red('setup', result.output, config.setup);
  }
  const all = { failures: [], unstable: [], evidence: [] };
  for (const job of config.jobs) {
    if (!needed(round, job, before)) {
      startJob(round, job.name, 'skipped');
      continue;
    }
    const outcome = await runJob(round, job);
    for (const key of Object.keys(all)) all[key].push(...outcome[key]);
  }
  // two jobs may run the same file
  const seen = new Set();
  return { failures: [...new Set(all.failures)], unstable: [...new Set(all.unstable)], evidence: all.evidence.filter(({ failure }) => !seen.has(failure) && seen.add(failure)) };
}

// an error of the CI itself is a red round too: silent, it would look as if nothing had changed
async function safely(round, before) {
  try {
    return await verify(round, before);
  } catch (error) {
    const message = error.stderr?.toString().trim() || error.message;
    appendFileSync(round.log, `\n${message}\n`);
    const job = round.jobs.at(-1)?.status === 'running' ? round.jobs.at(-1) : startJob(round, 'setup');
    job.status = 'failed';
    job.steps.push({ name: words.ciError, ok: false, durationMs: 0, log: message });
    return red(`CI: ${message.split('\n')[0]}`, message, 'git local-ci status');
  }
}

const count = (round, from) => Number(tryGit(round.dir, 'rev-list', '--count', `${from}..${round.sha}`) ?? 0);
const subjectOf = (dir, sha) => tryGit(dir, 'log', '-1', '--format=%s', sha) ?? '';

/** From the newest to the oldest, the commits after `from` up to the tested one. */
function commitsSince(round, from, limit) {
  const lines = tryGit(round.dir, 'log', `--max-count=${limit}`, '--format=%H%x09%s', `${from}..${round.sha}`)?.split('\n') ?? [];
  return lines.filter(Boolean).map((line) => ({ sha: line.slice(0, line.indexOf('\t')), subject: line.slice(line.indexOf('\t') + 1) }));
}

function suspects(round, green) {
  if (green === undefined) return { green: null, commits: [], more: 0 };
  const commits = commitsSince(round, green, SUSPECTS);
  return { green: { sha: green, subject: subjectOf(round.dir, green) }, commits, more: Math.max(0, count(round, green) - commits.length) };
}

function jobResults(round, before) {
  const jobs = { ...before.jobs };
  for (const { name, status } of round.jobs) {
    if (name === 'setup' || status === 'skipped') continue;
    jobs[name] = { result: status, passed: status === 'passed' ? round.sha : jobs[name]?.passed };
  }
  return jobs;
}

function conclude(round, before, outcome) {
  const broken = outcome.failures.length > 0;
  const now = Date.now();
  const flaky = { ...before.flaky };
  for (const file of outcome.unstable) flaky[file] = (flaky[file] ?? 0) + 1;
  return {
    tested: round.sha,
    testedAt: now,
    durationMs: now - round.startedAt,
    result: broken ? 'red' : 'green',
    green: broken ? before.green : round.sha,
    jobs: jobResults(round, before),
    failures: outcome.failures,
    range: broken && before.green ? { from: before.green, commits: count(round, before.green) } : undefined,
    brokenSince: broken ? (before.brokenSince ?? { sha: round.sha, at: now }) : undefined,
    log: round.log,
    flaky,
    runs: round.number,
  };
}

function startRound(dir, sha) {
  const before = store.readState(dir);
  const startedAt = Date.now();
  const log = join(dir, 'logs', `${startedAt}-${sha.slice(0, 7)}.log`);
  mkdirSync(dirname(log), { recursive: true });
  let files;
  const round = {
    dir,
    sha,
    log,
    startedAt,
    installed: store.readInstalled(dir),
    number: (before.runs ?? 0) + 1,
    subject: subjectOf(dir, sha),
    jobs: [],
    tracked: () => (files ??= git(round.worktree, '-c', 'core.quotePath=false', 'ls-files', '-z').split('\0')),
    progress: async () => {
      const { number, subject, jobs } = round;
      store.writeState(dir, { ...before, running: { sha, since: startedAt, number, subject, jobs } });
    },
  };
  return { round, before };
}

async function runOne(dir, sha) {
  const { round, before } = startRound(dir, sha);
  await round.progress();
  const outcome = await safely(round, before);
  const after = conclude(round, before, outcome);
  store.addHistory(dir, {
    number: round.number,
    sha,
    subject: round.subject,
    startedAt: round.startedAt,
    durationMs: after.durationMs,
    result: after.result,
    failures: outcome.failures,
    unstable: outcome.unstable,
    jobs: round.jobs,
    skippedCommits: before.tested ? commitsSince(round, before.tested, 50).filter((commit) => commit.sha !== sha) : [],
    log: round.log,
    suspects: suspects(round, before.green),
    evidence: outcome.evidence,
  });
  store.writeState(dir, after);
  store.dropPending(dir, sha);
  publish(dir, round.installed, before, after);
}

async function drain(dir) {
  for (;;) {
    const { name } = store.readInstalled(dir);
    const turn = await lock(store.turnLock(), { project: name }, { wait: true });
    try {
      // while it waited, a newer commit may have taken the place
      await runOne(dir, store.readPending(dir));
    } finally {
      turn();
    }
    if (store.readPending(dir) === undefined) return;
    // another project that is waiting looks once a second: it goes first
    await sleep(2500);
  }
}

/** Everything pending in this clone. Returns at once when another runner is already on it. */
export async function runPending(dir) {
  process.once('SIGTERM', () => {
    stopCurrent();
    process.exit(1);
  });
  await ensureServer({ wait: false });
  // again after letting go: a commit may have arrived between the last look and that
  while (store.readPending(dir) !== undefined) {
    const free = await lock(store.runnerLock(dir));
    if (free === undefined) return;
    try {
      if (store.readPending(dir) !== undefined) await drain(dir);
    } finally {
      free();
    }
  }
}
