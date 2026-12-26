// Stage clock. `mark` and `command` close the open stage and start another; `report` closes it, saves the history and
// prints only the commands that degraded (or, with --full, the table). It covers everything since the previous report.
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

/** Degraded: this many times the usual time, and at least this much longer, so short commands don't trip it. */
const RATIO = 1.5;
const EXTRA = 30_000;
/** Deliveries needed to know what is usual, and how many of the latest ones count. */
const ENOUGH = 3;
const RECENT = 10;

const HISTORY = process.env.WORK_TIME_HISTORY ?? join(homedir(), '.claude', 'work-time');

const [action, log, ...words] = process.argv.slice(2);

function fail(message) {
  console.error(`${message}\nUsage: stages.mjs mark|command <log> <stage> | stages.mjs report <log> [--full]`);
  process.exit(1);
}

const lines = (file) =>
  existsSync(file)
    ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
    : [];

function append(file, entry) {
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, `${JSON.stringify(entry)}\n`);
}

const clock = (ms) => {
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, '0')} s`;
};
const runs = (n) => `${n} ${n === 1 ? 'run' : 'runs'}`;

function median(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** One history per repository, shared by its worktrees. */
function historyFile() {
  let project = process.cwd();
  try {
    const args = ['rev-parse', '--path-format=absolute', '--git-common-dir'];
    project = execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    // not a repository: the folder itself
  }
  return join(HISTORY, `${project.replace(/[\\/]\.git$/, '').replace(/[^\w.-]+/g, '-')}.jsonl`);
}

function measure() {
  const entries = lines(log);
  const marks = entries.slice(entries.findLastIndex((e) => e.report) + 1);
  if (!marks.length) fail('Nothing marked since the last report.');
  const end = Date.now();
  const stages = new Map();
  for (const [i, { at, stage, command }] of marks.entries()) {
    const seen = stages.get(stage) ?? { ms: 0, times: 0, command: false };
    const ms = (marks[i + 1]?.at ?? end) - at;
    stages.set(stage, { ms: seen.ms + ms, times: seen.times + 1, command: seen.command || command === true });
  }
  return { stages, total: end - marks[0].at };
}

function table({ stages, total }) {
  console.log('| Stage | Duration | Share | Repetitions |\n| --- | --- | --- | --- |');
  for (const [name, { ms, times }] of stages) {
    console.log(`| ${name} | ${clock(ms)} | ${total ? Math.round((ms / total) * 100) : 0}% | ${times} |`);
  }
  console.log(`| **Total** | **${clock(total)}** | | |`);
}

/** Time and repeats are compared together: the total of the command in the delivery. */
function degraded(stages, history) {
  return [...stages].flatMap(([name, { ms, times, command }]) => {
    const before = history.filter((h) => h.stage === name).slice(-RECENT);
    if (!command || before.length < ENOUGH) return [];
    const usual = median(before.map((h) => h.ms));
    if (ms < usual * RATIO || ms - usual < EXTRA) return [];
    return [`${name}: ${clock(ms)} in ${runs(times)}, usually ${clock(usual)} in ${runs(median(before.map((h) => h.times)))}`];
  });
}

function report() {
  const seen = measure();
  const file = historyFile();
  if (words.includes('--full')) table(seen);
  else console.log(degraded(seen.stages, lines(file)).join('\n') || 'No degradation.');
  for (const [stage, { ms, times, command }] of seen.stages) if (command) append(file, { at: Date.now(), stage, ms, times });
  append(log, { at: Date.now(), report: true });
}

if (!log) fail('Missing the log path.');
if (action === 'mark' || action === 'command') {
  const stage = words.join(' ').trim();
  if (!stage) fail('Missing the stage name.');
  append(log, { at: Date.now(), stage, command: action === 'command' });
} else if (action === 'report') report();
else fail(`Unknown action: ${action}`);
