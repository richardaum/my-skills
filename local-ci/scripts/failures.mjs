// What the output of a job says: which test files failed, and the piece worth keeping.
import { stripVTControlCharacters } from 'node:util';

const LINE = /\bFAIL(?:ED)?\b|✗|×|\bfailed\b|\bError\b|\bERROR\b|✖|\bpanicked\b/;
const SCRIPT = String.raw`\.[cm]?[jt]sx?`;
const PATTERNS = [
  // vitest and jest, with the project's name before the file or not
  new RegExp(String.raw`^\s*FAIL\s+(.+?${SCRIPT})(?=\s*$| > | \[| \()`),
  // playwright
  new RegExp(String.raw`^\s+(?:\d+\) )?(?:\[[^\]]+\] › )?(\S.*?${SCRIPT}):\d+:\d+ › `),
  // pytest
  /^(?:FAILED|ERROR) (.+?\.py)(?=::| - |\s*$)/,
];

// something failed that no file explains: a limit of coverage, an error outside the tests
const BEYOND = /Coverage for .* does not meet|coverage threshold for|Required test coverage|FAIL Required|Unhandled (Error|Rejection)|caught \d+ unhandled/i;
// part of the suite did not run: the files that failed don't tell the whole story
const INCOMPLETE = /Interrupted: |stopping after \d+ failures|^\s*\d+ did not run/m;
// what a command line can't carry safely between double quotes
const UNQUOTABLE = /["`$%\r\n]/;

const clean = (output) => stripVTControlCharacters(output).split(/\r?\n/);

// the runner may print the path from its own folder, or after a label
function locate(found, tracked) {
  const path = found.replaceAll('\\', '/').replace(/^\.\//, '');
  const last = path.split(/\s+/).at(-1);
  for (const candidate of [path, last]) {
    if (tracked.includes(candidate)) return candidate;
    const ending = tracked.filter((file) => file.endsWith(`/${candidate}`));
    if (ending.length === 1) return ending[0];
  }
  return undefined;
}

/**
 * The test files that failed, from the root of the repository. `complete` is false when repeating them alone would not
 * tell whether the job passes.
 */
export function failedFiles(output, tracked) {
  const lines = clean(output);
  const found = new Set();
  for (const line of lines) {
    const match = PATTERNS.map((pattern) => pattern.exec(line)?.[1]).find(Boolean);
    if (match) found.add(locate(match, tracked));
  }
  const files = [...found].filter((file) => file !== undefined);
  const complete = files.length === found.size && !files.some((file) => UNQUOTABLE.test(file)) && !INCOMPLETE.test(lines.join('\n'));
  return { files, complete, beyond: BEYOND.test(output) };
}

export const retryCommand = (retry, file) => retry.replaceAll(/"?\{file\}"?/g, () => `"${file}"`);

export const isFailure = (line) => LINE.test(line);

/** What the page keeps of a step: the end and, when it failed, the lines of failure before it. */
export function excerpt(output, ok) {
  const lines = clean(output.trimEnd());
  const tail = lines.slice(ok ? -20 : -120);
  const before = ok ? [] : lines.slice(0, -tail.length).filter(isFailure);
  const head = before.length === 0 ? [] : [...before.slice(0, 30), '…'];
  return [...head, ...tail].join('\n').slice(-16_000);
}

/** The piece that explains one failure, for the prompt. */
export const evidence = (output) => clean(output.trimEnd()).slice(-40).join('\n').slice(-4000);
