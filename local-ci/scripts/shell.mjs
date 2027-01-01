// Runs one command of the project the way the CI does, with a time limit that takes everything it opened.
import { spawn, spawnSync } from 'node:child_process';
import { delimiter, join } from 'node:path';
import { jobEnv } from './git.mjs';

const WINDOWS = process.platform === 'win32';
// enough to read the failures of any suite; the log file has everything
const KEPT = 16 << 20;

export function killTree(pid, signal = 'SIGKILL') {
  if (WINDOWS) spawnSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  else {
    try {
      process.kill(-pid, signal);
    } catch {
      // already gone
    }
  }
}

// a virtual environment that the setup makes is the Python of the jobs, on any system
function environment(cwd) {
  const env = jobEnv();
  const name = Object.keys(env).find((key) => key.toUpperCase() === 'PATH') ?? 'PATH';
  env[name] = [join(cwd, '.venv', WINDOWS ? 'Scripts' : 'bin'), env[name]].join(delimiter);
  return env;
}

/** The command in progress, for whoever has to stop the runner. */
let current;
export const stopCurrent = () => current !== undefined && killTree(current);

export function shell(command, { cwd, minutes = 60, onOutput = () => {} }) {
  return new Promise((resolve) => {
    const child = spawn(command, { cwd, env: environment(cwd), shell: true, windowsHide: true, detached: !WINDOWS, stdio: ['ignore', 'pipe', 'pipe'] });
    current = child.pid;
    let output = '';
    let late = false;
    const collect = (text) => {
      onOutput(text);
      output = (output + text).slice(-KEPT);
    };
    const timer = setTimeout(() => {
      late = true;
      killTree(child.pid);
    }, minutes * 60_000);
    const finish = (code) => {
      clearTimeout(timer);
      current = undefined;
      if (late) collect(`\nlocal-ci: stopped at the time limit of ${minutes} min\n`);
      resolve({ code: late ? 1 : code, output, late });
    };
    for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', collect);
    child.once('error', (error) => {
      collect(error.message);
      finish(1);
    });
    child.once('close', (code) => finish(code ?? 1));
  });
}
