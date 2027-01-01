// The page: the projects, the rounds of one project, and one round.
import { isFailure } from './failures.mjs';
import { short, tryGit } from './git.mjs';
import { icon } from './icons.mjs';
import { holder } from './lock.mjs';
import { fixPrompt } from './prompt.mjs';
import { toFix } from './status.mjs';
import * as store from './store.mjs';
import { ago, duration, language, when, words } from './text.mjs';

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
export const escape = (value) => String(value).replaceAll(/[&<>"]/g, (char) => ENTITIES[char]);

const ICONS = { passed: 'check-circle-fill', failed: 'x-circle-fill', running: 'sync', queued: 'clock', skipped: 'skip', none: 'circle' };

/** The colored icon of the state, with its name for whoever doesn't see it. */
const stateIcon = (state) =>
  `<span class="state ${state}" title="${words.states[state]}">${icon(ICONS[state])}<span class="sr-only">${words.states[state]}</span></span>`;

const bare = (state, sha, subject) => ({ state, sha, subject, jobs: [], unstable: [], failures: [] });

/** What the page needs of one project, read once. */
export function read({ id, name, dir }) {
  const state = store.readState(dir);
  return { id, name, dir, branch: store.readInstalled(dir).branch, state, pending: store.readPending(dir), busy: store.runnerBusy(dir), history: store.readHistory(dir) };
}

function queued({ dir, name, state, pending, busy }) {
  if (pending === undefined || (busy && pending === state.running?.sha)) return [];
  const turn = holder(store.turnLock())?.project;
  const why = busy ? turn && turn !== name && words.waiting(turn) : words.noRunner;
  return [{ ...bare('queued', pending, tryGit(dir, 'log', '-1', '--format=%s', pending) ?? ''), why }];
}

function running({ state, busy }, now) {
  if (!busy || state.running === undefined) return [];
  const { sha, since, number, subject, jobs } = state.running;
  return [{ ...bare('running', sha, subject), number, at: since, durationMs: now - since, jobs }];
}

const finished = (entry) => [
  { ...entry, state: entry.result === 'green' ? 'passed' : 'failed', at: entry.startedAt },
  ...entry.skippedCommits.map((commit) => bare('skipped', commit.sha, commit.subject)),
];

/** From the newest to the oldest: waiting, running, finished, and the commits each one skipped. */
const views = (data, now) => [...queued(data), ...running(data, now), ...data.history.toReversed().flatMap(finished)];

const copyButton = (run, data) =>
  `<button type="button" class="copy" data-key="copy" data-prompt="${escape(fixPrompt(run, data))}" data-label="${words.copyPrompt}" data-copied="${words.copied}" data-failed="${words.notCopied}">${icon('copy')}<span aria-live="polite">${words.copyPrompt}</span></button>`;

const times = ({ at, durationMs }, now) =>
  // empty, it still keeps the branches in one column
  `<div class="times">${at === undefined ? '' : `<span>${icon('calendar')} ${ago(now - at)}</span><span>${icon('stopwatch')} ${duration(durationMs)}</span>`}</div>`;

const back = (href, text) => `<p class="back"><a href="${href}">${icon('arrow-left')} ${escape(text)}</a></p>`;

/** One line per project: whether the branch is broken comes before what the CI is doing. */
function projectRow(data, now) {
  const [newest = bare('none', '', words.noRounds), ...older] = views(data, now);
  const red = data.state.result === 'red' ? [newest, ...older].find((run) => run.state === 'failed') : undefined;
  const shown = red ?? newest;
  const working = shown === newest ? '' : `. ${words.states[newest.state]}: ${newest.subject}`;
  const why = red ? `${words.failed}: ${data.state.failures.join(', ')}${working}` : shown.subject;
  return `<li class="row" id="p-${data.id}"><div class="main">${stateIcon(shown.state)}<div><a class="name" href="/${data.id}/">${escape(data.name)}</a>
<p class="muted why">${escape(why)}</p></div></div><span class="branch">${escape(data.branch)}</span>${times(shown, now)}</li>`;
}

export function projectsPage(all, now) {
  const body = all.length === 0 ? `<div class="box"><div class="box-head"><h2>${words.noProjects}</h2></div></div>` : `<div class="box"><ol>${all.map((data) => projectRow(data, now)).join('')}</ol></div>`;
  return { title: words.app, main: `<div class="title"><h1>${words.app}</h1></div>${body}` };
}

const jobNames = (data) => [...new Set([...(data.state.running?.jobs ?? []), ...data.history.toReversed().flatMap((entry) => entry.jobs)].map((job) => job.name))].filter((name) => name !== 'setup');

function row(run, data, names, now) {
  const number = run.number === undefined ? '' : `#${run.number} `;
  const title = run.number === undefined ? `<span class="name">${escape(run.subject)}</span>` : `<a class="name" href="/${data.id}/${run.number}">${escape(run.subject)}</a>`;
  const ran = run.jobs.filter((job) => job.status !== 'skipped').map((job) => names.indexOf(job.name)).join(' ');
  return `<li class="row" data-key="${run.number ?? run.sha}" data-state="${run.state}" data-jobs="${ran}"><div class="main">${stateIcon(run.state)}<div>${title}
<p class="muted">${number}${icon('git-commit')} <code>${short(run.sha)}</code>${run.why ? `, ${escape(run.why)}` : ''}</p></div></div>
<span class="branch">${escape(data.branch)}</span>${times(run, now)}</li>`;
}

function box(data, runs, names, now) {
  if (runs.length === 0) return `<div class="box"><div class="box-head"><h2>${words.noRounds}</h2><p>${escape(words.whenItRuns(data.branch))}</p></div></div>`;
  const sorted = data.history.map((item) => item.durationMs).toSorted((a, b) => a - b);
  const usual = sorted.length === 0 ? '' : `, ${words.usually(duration(sorted[Math.floor(sorted.length / 2)]))}`;
  const states = ['passed', 'failed', 'running', 'queued', 'skipped'].map((state) => `<option value="${state}">${words.states[state]}</option>`);
  return `<div class="box"><div class="box-head"><p><strong>${words.rounds(data.history.length)}</strong> ${words.inAWeek}${usual}</p>
<label><span class="sr-only">${words.state}</span><select id="state"><option value="all">${words.allStates}</option>${states.join('')}</select></label></div>
<ol>${runs.map((run) => row(run, data, names, now)).join('')}</ol></div>`;
}

function alert(data, runs, now) {
  const { result, brokenSince, failures } = data.state;
  if (result !== 'red') return '';
  const since = brokenSince === undefined ? '' : words.since(when(brokenSince.at, now), `<code>${short(brokenSince.sha)}</code>`);
  const failed = runs.find((run) => run.state === 'failed');
  return `<div class="alert" data-key="alert"><div class="what"><span class="failed">${icon('x-circle-fill')}</span><p><strong>${escape(words.failing(data.branch))}</strong>${since}: ${escape(failures.join(', '))}</p></div>${failed === undefined ? '' : copyButton(failed, data)}</div>`;
}

function flaky({ state }) {
  const counted = Object.entries(state.flaky).toSorted(([, a], [, b]) => b - a);
  if (counted.length === 0) return '';
  const fix = new Set(toFix(state));
  const rows = counted.map(([file, count]) => `<li><code>${escape(file)}</code><span class="muted">${words.times(count, fix.has(file))}</span></li>`);
  return `<div class="flaky" data-key="flaky"><h3>${words.flaky}</h3><ul>${rows.join('')}</ul></div>`;
}

function filters(names) {
  // with a single job there is nothing to choose
  if (names.length < 2) return '';
  const one = (id, text, checked = '') => `<label><input class="sr-only" type="radio" name="job" id="job-${id}"${checked}> ${escape(text)}</label>`;
  return `<div class="filters" role="radiogroup" aria-label="${words.check}" data-key="filters">${one('all', words.allRounds, ' checked')}${names.map((name, index) => one(index, name)).join('')}</div>`;
}

/** Hides, without a script, the rows that the chosen job or state leaves out. */
export const FILTER_RULES = [
  ...Array.from({ length: 24 }, (_, index) => `body:has(#job-${index}:checked) .row:not([data-jobs~='${index}'])`),
  ...['passed', 'failed', 'running', 'queued', 'skipped'].map((state) => `body:has(#state > [value='${state}']:checked) .row:not([data-state='${state}'])`),
].join(',\n').concat(' { display: none; }');

export function projectPage(data, now) {
  const runs = views(data, now);
  const names = jobNames(data);
  const aside = `${filters(names)}${flaky(data)}`;
  const content = `<div class="content" data-key="content">${box(data, runs, names, now)}</div>`;
  return {
    title: `${words.app}: ${data.name}`,
    main: `${back('/', words.projects)}<div class="title" data-key="title"><h1>${escape(data.name)}</h1></div>${alert(data, runs, now)}
<div class="columns" data-key="columns">${aside && `<aside data-key="aside">${aside}</aside>`}${content}</div>`,
  };
}

function step(item, index, failures) {
  const marked = (line) => !item.ok && (isFailure(line) || failures.some((file) => line.includes(file)));
  const lines = item.log.split('\n').map((line) => `<li${marked(line) ? ' class="mark"' : ''}><span>${escape(line)}</span></li>`);
  // the one that failed comes open
  return `<details${item.ok ? '' : ' open'} class="step" data-key="step-${index}"><summary>${icon('chevron-right')}${stateIcon(item.ok ? 'passed' : 'failed')}<span class="name">${escape(item.name)}</span><span class="took">${duration(item.durationMs)}</span></summary><ol class="log" tabindex="0">${lines.join('')}</ol></details>`;
}

function jobBlock(run, job, index) {
  const took = job.status === 'skipped' ? '' : `<span class="muted">${duration(job.durationMs)}</span>`;
  const body = job.status === 'skipped' ? `<p>${words.skippedWhy}</p>` : job.steps.map((item, at) => step(item, at, run.failures)).join('');
  return `<section class="box job" id="j${index}"><div class="box-head"><h2>${stateIcon(job.status)} ${escape(job.name)}</h2>${took}</div>${body}</section>`;
}

function annotations(run) {
  const items = [
    ...run.failures.map((file) => `<span class="failed">${icon('x-circle-fill')}</span><span>${words.failed}: <code>${escape(file)}</code></span>`),
    ...run.unstable.map((file) => `<span class="running">${icon('alert')}</span><span>${words.unstable}: <code>${escape(file)}</code> ${words.unstableWhy}</span>`),
  ];
  if (items.length === 0) return '';
  return `<div class="box annotations" data-key="annotations"><div class="box-head"><h2>${words.annotations}</h2></div><ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul></div>`;
}

const field = (name, value) => `<div><dt>${name}</dt><dd>${value}</dd></div>`;

/** `undefined` when that round doesn't exist. */
export function roundPage(data, number, now) {
  const run = views(data, now).find((one) => one.number === number);
  if (run === undefined) return undefined;
  const log = run.log === undefined ? '' : field(words.log, `<a href="/${data.id}/${number}/log">${words.wholeLog}</a>`);
  const jumps = run.jobs.map((job, index) => `<li><a href="#j${index}">${stateIcon(job.status)} ${escape(job.name)}</a></li>`).join('');
  return {
    title: `${words.app}: ${data.name} #${number}`,
    main: `${back(`/${data.id}/`, data.name)}
<div class="title" data-key="title">${stateIcon(run.state)}<h1>${escape(run.subject)} <span class="muted">#${number}</span></h1>${run.state === 'failed' ? copyButton(run, data) : ''}</div>
<div class="columns" data-key="columns"><aside data-key="aside"><h3>${words.jobs}</h3><ul class="jobs">${jumps}</ul></aside><div class="content" data-key="content">
<dl class="box summary" data-key="summary">${field(words.state, words.states[run.state])}${field(words.started, when(run.at, now))}${field(words.took, duration(run.durationMs))}${field(words.commit, `<code>${short(run.sha)}</code> ${escape(words.onBranch(data.branch))}`)}${log}</dl>
${annotations(run)}${run.jobs.map((job, index) => jobBlock(run, job, index)).join('')}</div></div>`,
  };
}

export const document = ({ title, main }, version) => `<!doctype html>
<html lang="${language === 'pt' ? 'pt-BR' : 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="version" content="${version}">
<title>${escape(title)}</title>
<link rel="stylesheet" href="/app.css">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<script type="module" src="/start.js"></script>
</head>
<body>
<main class="shell">
${main}
</main>
<p class="offline" role="status" hidden>${words.offline}</p>
</body>
</html>
`;
