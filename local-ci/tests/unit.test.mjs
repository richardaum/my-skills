// The parts that decide something from a text: the file, the output of the test tools, the proposal. And the lock.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { parseConfig } from '../scripts/config.mjs';
import { failedFiles, retryCommand } from '../scripts/failures.mjs';
import { busy, lock } from '../scripts/lock.mjs';
import { propose } from '../scripts/propose.mjs';
import { writeSection } from '../scripts/agents.mjs';

const job = { name: 'test', run: 'npm test' };
const wrong = (config) => { try { parseConfig(typeof config === 'string' ? config : JSON.stringify(config)); return 'nothing'; } catch (error) { return error.message; } };

test('local-ci.json: what is wrong is said by name', () => {
  assert.equal(wrong({ branch: 'main', setup: 'npm ci', copy: ['.env.test'], jobs: [{ ...job, when: ['src'], retry: 'x {file}', timeout: 5 }] }), 'nothing');
  assert.match(wrong('{ "branch": '), /not valid JSON/);
  assert.match(wrong([]), /must be an object/);
  assert.match(wrong({ jobs: [] }), /branch is missing.*jobs must be a list of 1 to 20/);
  assert.match(wrong({ branch: 'main', jobs: [{ name: 'a', command: 'x' }] }), /jobs\[0\]\.command is not known.*jobs\[0\]\.run is missing/);
  assert.match(wrong({ branch: 'main', jobs: [job, job] }), /two jobs are called "test"/);
  for (const path of ['../.env', 'C:\\x', '/etc/passwd', 'a/../../b']) assert.match(wrong({ branch: 'main', copy: [path], jobs: [job] }), /must be inside the project/);
});

// pieces of the real output of vitest 5, jest 30, playwright 1.6x and pytest 9
const OUTPUTS = {
  vitest: '\u001b[31m FAIL \u001b[39m tests/a.test.js > bad one\nAssertionError: expected 1 to be 2\n ❯ tests/a.test.js:1:94\n FAIL  tests/sub/broken.test.js [ tests/sub/broken.test.js ]\n Test Files  2 failed | 1 passed (3)',
  'vitest with projects': ' FAIL   web  tests/a.test.js > bad one\n FAIL  |api| tests/sub/broken.test.js > other',
  jest: 'FAIL tests/a.test.js (5.2 s)\n  ● bad\n\n      at Object.<anonymous> (tests/a.test.js:1:26)\nFAIL tests/sub/broken.test.js\nTests: 1 failed',
  playwright: '  1) [chromium] › tests\\a.test.js:1:50 › falls ─────\n\n    Error: expect(received)\n\n  2) sub\\broken.test.js:3:1 › other ───\n  2 failed\n    [chromium] › tests\\a.test.js:1:50 › falls ───',
};
const TRACKED = ['tests/a.test.js', 'tests/sub/broken.test.js', 'tests/c.test.js', 'tests/test_a.py', 'tests/with space/test_b.py', 'src/$id.test.js'];

test('the files that failed, from the output of each tool', () => {
  for (const [tool, output] of Object.entries(OUTPUTS)) {
    assert.deepEqual(failedFiles(output, TRACKED), { files: ['tests/a.test.js', 'tests/sub/broken.test.js'], complete: true, beyond: false }, tool);
  }
  const pytest = 'FAILED tests/test_a.py::test_bad - assert 1 == 2\nFAILED tests/with space/test_b.py::test_x\n== 2 failed in 0.2s ==';
  assert.deepEqual(failedFiles(pytest, TRACKED).files, ['tests/test_a.py', 'tests/with space/test_b.py']);
  assert.deepEqual(failedFiles('error: cannot find type `X`\nFailed', TRACKED), { files: [], complete: true, beyond: false });
});

test('when the files alone would not tell, it says so', () => {
  const alone = (output) => failedFiles(output, TRACKED).complete;
  assert.equal(alone('ERROR tests/test_a.py\n!!! Interrupted: 1 error during collection !!!'), false, 'the other tests never ran');
  assert.equal(alone('  1) tests/a.test.js:1:1 › x\n  1 failed\n  4 did not run'), false);
  assert.equal(alone(' FAIL  gone/z.test.js > x\n FAIL  tests/a.test.js > x'), false, 'one of them is not in the repository');
  assert.equal(alone(' FAIL  src/$id.test.js > x'), false, 'a name the command line would change');
  assert.equal(failedFiles('FAIL tests/a.test.js\nJest: "global" coverage threshold for lines (80%) not met: 70%', TRACKED).beyond, true);
  assert.equal(retryCommand('npx jest {file}', 'a b.test.js'), 'npx jest "a b.test.js"');
  assert.equal(retryCommand('npx jest "{file}"', 'a.test.js'), 'npx jest "a.test.js"');
});

function folder(files) {
  const root = mkdtempSync(join(tmpdir(), 'ci-proposal-'));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(root, 'none'), GIT_CONFIG_NOSYSTEM: '1' };
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: root, env });
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), typeof text === 'string' ? text : JSON.stringify(text));
  }
  git('init', '-q', '-b', 'trunk');
  git('commit', '-q', '--allow-empty', '-m', 'x');
  return { root, remove: () => rmSync(root, { recursive: true, force: true, maxRetries: 5 }) };
}
function proposed(files) {
  const { root, remove } = folder(files);
  try { return propose(root); } finally { remove(); }
}

test('proposal: Node, with the manager of the lockfile', () => {
  const scripts = { dev: 'vite', lint: 'eslint .', 'lint:fix': 'eslint . --fix', typecheck: 'tsc', test: 'vitest', 'test:run': 'vitest run', 'test:e2e': 'playwright test', build: 'vite build' };
  const { config, missing } = proposed({ 'package.json': { scripts, devDependencies: { vitest: '5' } }, 'pnpm-lock.yaml': '' });
  assert.deepEqual(config, {
    branch: 'trunk',
    setup: 'pnpm install --frozen-lockfile',
    jobs: [
      { name: 'lint', run: 'pnpm lint' },
      { name: 'typecheck', run: 'pnpm typecheck' },
      { name: 'test:run', run: 'pnpm test:run', retry: 'pnpm exec vitest run {file}' },
      { name: 'build', run: 'pnpm build' },
      { name: 'test:e2e', run: 'pnpm test:e2e', retry: 'pnpm exec playwright test {file}' },
    ],
  });
  assert.deepEqual(missing, []);
});

test('proposal: warns instead of guessing', () => {
  const both = proposed({ 'package.json': { scripts: { test: 'vitest --watch && playwright test', lint: 'eslint --fix .' }, dependencies: { x: '1' } }, '.gitignore': '.env\n', '.env': 'A=1' });
  assert.equal(both.config.jobs[1].retry, undefined, 'repeating a file would hide the second command');
  for (const text of [/never end/, /changes files/, /no lockfile/, /outside git: \.env/]) assert.ok(both.notes.some((note) => text.test(note)), String(text));
  const outside = proposed({ 'package.json': { scripts: { build: 'node build.js' } }, '.gitignore': 'site.local.json\n*.log\ndist/\n.claude/*.local.json\n', 'site.local.json': '{}', 'npm.log': '', 'dist/a.html': '', '.claude/settings.local.json': '{}' });
  assert.deepEqual(outside.notes.filter((note) => note.startsWith('outside git')).map((note) => note.split('. If')[0]), ['outside git: site.local.json'], 'any file a command may read, without folders, logs and the settings of editors');
  const none = proposed({ 'package.json': { scripts: { test: 'echo "Error: no test specified" && exit 1', build: 'tsc' } } });
  assert.deepEqual([none.config.jobs.map((one) => one.name), none.config.setup, none.missing], [['build'], undefined, ['tests', 'lint']]);
  assert.deepEqual(proposed({ 'notes.md': 'x' }).config.jobs, []);
});

test('proposal: Python, Rust, Go and Makefile', () => {
  const uv = proposed({ 'pyproject.toml': '[project]\ndependencies = []\n[dependency-groups]\ndev = ["pytest", "ruff"]\n', 'uv.lock': '', 'tests/test_a.py': '' });
  assert.deepEqual([uv.config.setup, uv.config.jobs], ['uv sync --frozen', [{ name: 'lint', run: 'uv run ruff check .' }, { name: 'test', run: 'uv run pytest', retry: 'uv run pytest {file}' }]]);
  const pip = proposed({ 'requirements.txt': 'flask\n', 'tests/test_a.py': '' });
  assert.match(pip.config.setup, /venv\.create\('\.venv', with_pip=True\).*pip install --quiet -r requirements\.txt pytest$/);
  assert.match(pip.config.jobs[0].run, /^python3? -m pytest$/);
  assert.deepEqual(proposed({ 'Cargo.toml': '' }).config.jobs.map((one) => one.run), ['cargo clippy --all-targets -- -D warnings', 'cargo test --workspace']);
  assert.deepEqual(proposed({ 'go.mod': '', 'a_test.go': '' }).config.jobs.map((one) => one.name), ['go vet', 'go build', 'go test']);
  assert.deepEqual(proposed({ Makefile: 'CC := gcc\ntest: build\n\tx\nbuild:\n\ty\ndeploy:\n' }).config.jobs.map((one) => one.run), ['make test', 'make build']);
});

test('the section goes to the file the project uses, in its language, once', () => {
  const { root, remove } = folder({ 'CLAUDE.md': '# Regras\r\n\r\nNão use var. Você roda os testes antes. Arquivos pequenos para todos.\r\n' });
  try {
    assert.equal(writeSection(root, { branch: 'main', jobs: [job] }), 'CLAUDE.md');
    assert.equal(writeSection(root, { branch: 'main', jobs: [job] }), undefined);
    assert.equal(writeSection(root, { branch: 'main', jobs: [job, { name: 'lint' }] }), 'CLAUDE.md');
    const text = execFileSync(process.execPath, ['-e', 'process.stdout.write(require("fs").readFileSync(process.argv[1]))', join(root, 'CLAUDE.md')], { encoding: 'utf8' });
    assert.equal(text.match(/## CI local/g).length, 1);
    assert.match(text, /test, lint/);
    assert.doesNotMatch(text, /[^\r]\n/);
  } finally { remove(); }
});

test('lock: one at a time, the dead give way, a reused process number too', async () => {
  const root = mkdtempSync(join(tmpdir(), 'ci-lock-'));
  const path = join(root, 'a.lock');
  try {
    let inside = 0;
    await Promise.all(Array.from({ length: 6 }, async () => {
      const free = await lock(path, {}, { wait: true, poll: 5 });
      assert.equal(++inside, 1);
      await new Promise((done) => setTimeout(done, 5));
      inside -= 1;
      free();
    }));
    const free = await lock(path);
    assert.equal(busy(path), true);
    assert.equal(await lock(path), undefined);
    free();
    assert.equal(busy(path), false);

    const gone = Number(execFileSync(process.execPath, ['-p', 'process.pid'], { encoding: 'utf8' }));
    writeFileSync(path, JSON.stringify({ pid: gone, token: 'dead' }));
    (await lock(path))();

    // alive, but it is another program with the number of the runner that died: it never touches the file
    writeFileSync(path, JSON.stringify({ pid: process.pid, token: 'reused' }));
    utimesSync(path, new Date(0), new Date(0));
    assert.equal(busy(path), false);
    (await lock(path, {}, { poll: 20 }))();
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('the style of the page: no block left open or closed twice, which would silently drop the next rule', () => {
  const css = readFileSync(new URL('../scripts/app/app.css', import.meta.url), 'utf8').replaceAll(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0;
  for (const [index, line] of css.split('\n').entries()) {
    for (const mark of line.match(/[{}]/g) ?? []) depth += mark === '{' ? 1 : -1;
    assert.ok(depth >= 0, `closed twice near line ${index + 1}`);
  }
  assert.equal(depth, 0);
});
