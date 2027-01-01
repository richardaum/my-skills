#!/usr/bin/env node
// The local CI: `git local-ci <command>` in a project where it is installed, or this file directly.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

// this file never asks "am I the main module?": reached through a symbolic link, the answer would be no
const args = process.argv.slice(2);
const homeAt = args.indexOf('--home');
if (homeAt !== -1) [, process.env.LOCAL_CI_HOME] = args.splice(homeAt, 2);
const command = args.shift() ?? 'help';
const flag = (name) => args.includes(`--${name}`);

/** `--no-x`, `--x`, or what was chosen before. */
const choice = (name) => (flag(`no-${name}`) ? false : flag(name) ? true : undefined);

const HELP = `git local-ci <command>

  propose     writes a first local-ci.json from what the project has
  try         runs the jobs of local-ci.json here, as the CI would; \`try test\` runs only that one
  install     installs or updates the CI in this clone, and starts the first round
                --no-orca     plain git worktree even if Orca is here     --no-notify   no notifications
                (kept in the next installs; --orca and --notify undo them)
  run         tests the newest commit and waits; exits with 1 if it failed
  status      what the CI found                       --line   one line, never fails     --json   everything
  open        opens the page with the rounds
  uninstall   takes out hooks, alias, worktree and records
`;

const fail = (message) => {
  console.error(`local-ci: ${message}`);
  process.exitCode = 1;
};

const NOT_INSTALLED = 'the CI is not installed in this clone';

async function dirHere() {
  const { stateDir, readInstalled } = await import('./store.mjs');
  const dir = stateDir(process.cwd());
  return readInstalled(dir) === undefined ? undefined : dir;
}

async function commandPropose() {
  const { propose } = await import('./propose.mjs');
  const { tryGit } = await import('./git.mjs');
  const root = tryGit(process.cwd(), 'rev-parse', '--show-toplevel');
  if (!root) return fail('this is not the folder of a git project');
  const { config, notes, missing } = propose(root);
  const path = join(root, 'local-ci.json');
  const text = `${JSON.stringify(config, null, 2)}\n`;
  const existed = existsSync(path);
  if (!existed && config.jobs.length > 0) writeFileSync(path, text);
  console.log(`${text}\n${existed ? 'local-ci.json already exists and was not changed; this is what would be proposed today' : config.jobs.length > 0 ? 'written to local-ci.json' : 'nothing to run was found: local-ci.json was not written'}`);
  for (const note of notes) console.log(`note: ${note}`);
  for (const what of missing) console.log(`missing: the project has no ${what}`);
}

async function commandTry() {
  const { parseConfig, FILE } = await import('./config.mjs');
  const { readText } = await import('./store.mjs');
  const { shell } = await import('./shell.mjs');
  const { tryGit } = await import('./git.mjs');
  const root = tryGit(process.cwd(), 'rev-parse', '--show-toplevel') ?? process.cwd();
  const source = readText(join(root, FILE));
  if (source === undefined) return fail(`${FILE} is missing`);
  const { jobs } = parseConfig(source);
  const wanted = args.length === 0 ? jobs : jobs.filter((job) => args.includes(job.name));
  if (wanted.length === 0) return fail(`no job is called "${args.join(' ')}"`);
  const results = [];
  for (const { name, run, timeout } of wanted) {
    console.log(`\n$ ${run}`);
    const started = Date.now();
    const { code } = await shell(run, { cwd: root, minutes: timeout, onOutput: (text) => process.stdout.write(text) });
    results.push(`${code === 0 ? 'passed' : 'FAILED'}  ${name}  ${Math.round((Date.now() - started) / 1000)} s`);
    if (code !== 0) process.exitCode = 1;
  }
  console.log(`\n${results.join('\n')}`);
}

async function commandInstall() {
  const { install } = await import('./install.mjs');
  const done = install(process.cwd(), { notify: choice('notify'), useOrca: choice('orca') });
  const how = { files: 'beside the ones that existed', folder: 'through a folder of the CI that calls the project\'s own hooks (core.hooksPath of this clone changed)' };
  console.log(`installed: ${done.name}, branch ${done.branch}`);
  console.log(`worktree: ${done.worktree}${done.orca ? ' (in Orca)' : ''}`);
  console.log(`hooks: ${how[done.hooks.way]}`);
  if (done.section) console.log(`${done.section}: section "Local CI" written`);
  if (!done.committed) console.log('next: commit local-ci.json and the section; that commit also proves the hook');
  console.log(done.started ? 'round started: `git local-ci run` waits for it, `git local-ci status` shows it' : 'the newest commit was already tested: `git local-ci status`');
}

async function commandRun() {
  const dir = await dirHere();
  if (dir === undefined) return fail(NOT_INSTALLED);
  const { queue, headOf } = await import('./install.mjs');
  const { readInstalled, readPending, runnerBusy } = await import('./store.mjs');
  const { readStatus, statusLine } = await import('./status.mjs');
  const sha = headOf(dir, readInstalled(dir).branch);
  // a round of this commit that is already on its way is the one to wait for
  if (!(runnerBusy(dir) && readPending(dir) === sha)) queue(dir, sha);
  let quiet = 0;
  while (quiet < 20) {
    await sleep(500);
    if (readPending(dir) === undefined && !runnerBusy(dir)) break;
    quiet = runnerBusy(dir) ? 0 : quiet + 1;
  }
  const status = readStatus(dir);
  console.log(statusLine(status));
  if (quiet >= 20) return fail(`the runner did not start: see ${join(dir, 'runner.log')}`);
  if (status.log) console.log(status.log);
  process.exitCode = status.result === 'green' ? 0 : 1;
}

async function commandStatus() {
  const dir = await dirHere();
  if (dir === undefined) return fail(NOT_INSTALLED);
  const { readStatus, statusLine, details } = await import('./status.mjs');
  if (flag('json')) return console.log(JSON.stringify(readStatus(dir), null, 2));
  const { repairHooks } = await import('./install.mjs');
  const { words } = await import('./text.mjs');
  const repaired = repairHooks(dir) ? [words.detail.hooksBack] : [];
  const status = readStatus(dir);
  console.log([statusLine(status), ...repaired, ...(await details(dir, status))].join('\n'));
}

/** For the end of other commands: one line, or nothing. */
async function statusInOneLine() {
  try {
    const dir = await dirHere();
    if (dir === undefined) return;
    const { readStatus, statusLine } = await import('./status.mjs');
    console.log(statusLine(readStatus(dir)));
  } catch {
    // whoever called doesn't depend on this
  }
}

async function commandOpen() {
  const { openPage } = await import('./open.mjs');
  const { readInstalled } = await import('./store.mjs');
  const dir = await dirHere();
  console.log(await openPage(dir === undefined ? '/' : `/${readInstalled(dir).id}/`));
}

async function commandUninstall() {
  const { uninstall } = await import('./install.mjs');
  const done = await uninstall(process.cwd());
  if (done === undefined) return console.log(NOT_INSTALLED);
  if (done.outcome === 'kept') console.log(`${done.worktree} was left where it is: it doesn't have the mark of this CI`);
  console.log(`uninstalled: ${done.name}. local-ci.json and the section of AGENTS.md or CLAUDE.md are still in the project: remove them if nobody else uses this CI`);
}

async function commandExecute() {
  const { runPending } = await import('./run.mjs');
  const { home, note } = await import('./store.mjs');
  // the hook writes it with slashes
  const dir = resolve(args[0]);
  // whoever started it may be in a folder that someone wants to move or delete
  mkdirSync(home(), { recursive: true });
  process.chdir(home());
  await runPending(dir).catch((error) => note(dir, error.stack));
}

/** The click on the notification: `local-ci:<project>/<round>`. Any program can call this address, so it only opens a page. */
async function commandClick() {
  const [, id, round] = /^local-ci:\/*([a-z0-9-]+)\/(\d+)\/?$/.exec(args[0] ?? '') ?? [];
  if (id === undefined) return;
  const { openPage } = await import('./open.mjs');
  await openPage(`/${id}/${round}`);
}

const COMMANDS = {
  propose: commandPropose,
  try: commandTry,
  install: commandInstall,
  run: commandRun,
  status: flag('line') ? statusInOneLine : commandStatus,
  open: commandOpen,
  uninstall: commandUninstall,
  execute: commandExecute,
  click: commandClick,
  serve: async () => (await import('./server.mjs')).serve(),
};

if (Object.hasOwn(COMMANDS, command)) await COMMANDS[command]().catch?.((error) => fail(error.stderr?.toString().trim() || error.message));
else {
  console.log(HELP);
  if (!['help', '--help', '-h'].includes(command)) process.exitCode = 1;
}
