// `local-ci.json`: the only file of the CI that is part of the project.
import { isAbsolute } from 'node:path';

export const FILE = 'local-ci.json';
const MAX_JOBS = 20;

const text = (value) => typeof value === 'string' && value.trim() !== '';
const list = (value) => Array.isArray(value) && value.length > 0 && value.every(text);

const ROOT = {
  branch: [text, 'the name of the branch to test'],
  setup: [text, 'a command'],
  copy: [list, 'a list of file names'],
  jobs: [(value) => Array.isArray(value) && value.length > 0 && value.length <= MAX_JOBS, `a list of 1 to ${MAX_JOBS} jobs`],
};
const JOB = {
  name: [(value) => text(value) && value.length <= 40 && !/[\n<>"]/.test(value), 'a short name'],
  run: [text, 'a command'],
  when: [list, 'a list of paths'],
  retry: [(value) => text(value) && value.includes('{file}'), 'a command with {file} where the test file goes'],
  timeout: [(value) => typeof value === 'number' && value > 0, 'a number of minutes'],
};

function check(value, fields, required, where) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return [`${where || 'the file'} must be an object`];
  const at = (name) => (where ? `${where}.${name}` : name);
  const known = Object.keys(fields);
  return [
    ...Object.keys(value).filter((name) => !known.includes(name)).map((name) => `${at(name)} is not known (known: ${known.join(', ')})`),
    ...required.filter((name) => value[name] === undefined).map((name) => `${at(name)} is missing: ${fields[name][1]}`),
    ...known.filter((name) => value[name] !== undefined && !fields[name][0](value[name])).map((name) => `${at(name)} must be ${fields[name][1]}`),
  ];
}

// a file named there is overwritten in the CI's worktree, so it can't point anywhere else
const escapes = (path) => isAbsolute(path) || /^[a-z]:|^[\\/]/i.test(path) || path.split(/[\\/]/).includes('..');

function problems(config) {
  const found = check(config, ROOT, ['branch', 'jobs'], '');
  if (found.length > 0) return found;
  found.push(...config.jobs.flatMap((job, index) => check(job, JOB, ['name', 'run'], `jobs[${index}]`)));
  const names = config.jobs.map((job) => job?.name);
  const repeated = names.find((name, index) => names.indexOf(name) !== index);
  if (repeated !== undefined) found.push(`two jobs are called "${repeated}"`);
  if (names.includes('setup')) found.push('"setup" is the name of the preparation: call the job something else');
  found.push(...(config.copy ?? []).filter(escapes).map((path) => `copy: "${path}" must be inside the project`));
  return found;
}

/** Reads the text of `local-ci.json`, or throws with everything that is wrong, in one line. */
export function parseConfig(source) {
  let config;
  try {
    config = JSON.parse(source.replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new Error(`${FILE} is not valid JSON: ${error.message.split('\n')[0]}`);
  }
  const found = problems(config);
  if (found.length > 0) throw new Error(`${FILE}: ${found.join('; ')}`);
  return config;
}
