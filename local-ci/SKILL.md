---
name: local-ci
description: Use when this skill is inside the project's own `.claude/skills` and `git local-ci status` does not work in the clone yet, when the user asks for a local CI, for tests in the background on every commit or merge, or to be told when the main branch breaks without GitHub Actions or a server ("CI local", "roda os testes a cada commit", "me avisa se a main quebrar"), when AGENTS.md, CLAUDE.md or an error mentions `git local-ci` or `local-ci.json`, and when that CI is red, stuck, outdated or has to be removed.
---

# Local CI

Every commit or merge on the main branch is tested in the background, in a worktree of its own, on this computer. The commit returns at once; a notification appears only when the branch breaks and when it passes again.

The engine stays in this skill's folder (Node 22 or newer and git 2.31 or newer, no packages). The project gets two things: `local-ci.json` and a section in AGENTS.md or CLAUDE.md. Never copy the engine into the project or write another one.

## When to act

| Where this skill is | `git local-ci status` in the project | Do |
| --- | --- | --- |
| In the project (`.claude/skills/local-ci`) | Fails | Install now, without asking, before the work you came for: whoever put it there asked for it |
| In the project | Works | Nothing to install. Use it (see "Living with it") |
| Only in the user's folder (`~/.claude/skills`) | Fails | Install only when the user asks |

## Install

`CI` below is `node "<this skill's folder>/scripts/local-ci.mjs"`, run from inside the project. If `local-ci.json` already exists, start at step 3.

1. **Propose:** `CI propose` writes `local-ci.json` from package.json and its lockfile, pyproject.toml, requirements, Cargo.toml, go.mod or a Makefile, and prints what it doubts and which usual checks it didn't find, if any.
2. **Correct the draft.** It is a guess by file names. Read the project's scripts and its rules, and fix it with the next section.
3. **Prove the commands:** `CI try` runs every job here, with the shell and the environment of the CI; `CI try test` runs one. It doesn't run `setup`, so it depends on what is installed here. If all that is missing is a dependency that `setup` installs (`No module named ...`), the command is right: leave it, and the first round proves it. Any other failure would repeat in the CI: correct the command. The opposite also happens: a command passes here because it reads a file outside git. Look for those files in what the commands run, and name them in `copy`. If the code is what is broken, leave the job in and tell the user; never drop a job to get a green round.
4. **Install:** `CI install`. It creates the worktree, adds the hooks beside the existing ones (when they live in a `core.hooksPath`, that setting of this clone now points to a folder that calls them too), creates the alias `git local-ci` in this clone, writes the section and starts the first round.
5. **Wait for the first round:** `git local-ci run` ends with the result, and can take as long as all the jobs together: use a long timeout or the background. Red because of the environment (a missing file, a missing tool): fix `local-ci.json` and repeat from step 4.
6. **Read the section against the rules the project already has.** If one of them asks for the tests, or any full run, before delivering, leave both and ask the user which one holds. If one tells people to run `git config core.hooksPath ...`, add to it that `git local-ci status` comes right after: the setting turns the CI off until then.
7. **Commit `local-ci.json` and the section**, in the way the project commits. That commit starts a second round, which proves the hook: `git local-ci run` waits for it and `git local-ci status` shows it. If you may not commit, tell the user these two files are waiting.

Done means `git local-ci status` shows a finished round of the newest commit. In the delivery, tell the user: what runs, the result, what the project lacks, that the logs keep the output of the commands (see "Limits"), and that no notification was seen yet, since it only appears when the branch breaks. Don't break the branch to show it.

Running `install` again is safe: it updates and duplicates nothing. Do it after changing `branch` or updating the skill.

## local-ci.json

```json
{
  "branch": "main",
  "setup": "npm ci",
  "copy": [".env.test"],
  "jobs": [
    { "name": "lint", "run": "npm run lint" },
    { "name": "test", "run": "npm test", "retry": "npx vitest run {file}" },
    { "name": "e2e", "run": "npm run test:e2e", "retry": "npx playwright test {file}", "when": ["src", "e2e"], "timeout": 30 }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `branch` | The branch whose commits are tested |
| `setup` | Optional. Prepares the worktree in every round. If it fails, nothing else runs |
| `copy` | Optional. Files outside git that the commands need, one by one, by name. Nothing else outside git reaches the worktree |
| `jobs` | In order, from the quickest to the slowest. All of them run, even after one fails |
| `run` | One tool per job: what comes after `&&` doesn't run when the first part fails |
| `retry` | Optional. Repeats one test file, with `{file}` in its place. Understands the output of vitest, jest, Playwright and pytest. Only for a job that runs that test tool and nothing else, directly or through a script (`npm test` that is just `vitest run` counts). Without it, the whole job runs once more |
| `when` | Optional. Paths (git pathspecs) that ask for the job: without a change in them since it last passed, it is skipped. Use it on slow jobs |
| `timeout` | Optional, in minutes. 60 if absent. The limit stops everything the command opened |

- Commands run in `cmd.exe` on Windows and `sh` elsewhere. Write what works in both: double quotes, no `VAR=x command`, no `./script`.
- Every command has to end by itself and change nothing: no watch mode, no `--fix`.
- `CI=true` and `LOCAL_CI=1` are set. If `setup` makes a `.venv`, its programs come first in the path.
- **A project without tests** runs what it has: lint, types, build. Say what is missing; don't write a test or install a tool to fill the file.

## Living with it

| Command | Does |
| --- | --- |
| `git local-ci status` | The result, the failures, the flaky files, the log, the page and the worktree. It also puts the hooks back if another tool erased them |
| `git local-ci status --line` | One line and never an error, for the end of the project's own check command. `--json` has everything |
| `git local-ci run` | Tests the newest commit, or joins its round, and waits. Exits with 1 if it failed |
| `git local-ci open` | The page with the rounds of every installed project, in the browser |
| `git local-ci uninstall` | Takes out hooks, alias, worktree and records, and leaves the other hooks as they were. The two files in the project stay: remove them when the project gives the CI up |

- **Delivering:** run only what is quick and covers the change. The full run belongs to the CI.
- **Red:** read the log that `status` names, fix the cause, commit. "Copy prompt" on the page has the suspects and the command that repeats each failure.
- **Flaky:** the file failed and passed alone, and the round stays green. The second time, `status` asks for a fix: do it, or tell the user.
- **Only the newest commit** waits while a round runs, and rounds run one at a time on the whole computer, across projects. `status` says which project it is waiting for.
- **Not tested:** `git pull --rebase` and `git reset` run no commit or merge hook. `status` says so, and `git local-ci run` tests it.
- **Never delete the worktree** that `status` shows, and never work in it: each round throws away what is there.

## Common mistakes

| Mistake | Instead |
| --- | --- |
| Reporting it ready after `install` | Wait for the first round to finish and read it |
| Writing a script or a hook of your own for what is described here | Use the commands. If one fails, show its error |
| Putting `.env` in `copy` because it exists | Only the file a command fails without, and prefer the one made for tests |
| Running the whole suite before every delivery "to be safe" | The CI does it after the commit |

## Limits

- The logs and the page keep what the commands print, for 7 days, in `.git/local-ci/`. A command that prints a token leaves it there: tell the user, and take the value out of the output. The page answers only on this computer.
- Notifications, and the click that brings the open tab to the front, were made for Windows with Chrome and Edge; the engine's tests only simulate them. On macOS and Linux there is a simple notification without the click, and none of it was proven there: say so when installing on them.
- Nothing starts with the computer. The page's server starts with a round or with `open`, and ends after 3 hours without use. A round interrupted by a shutdown waits for the next commit or `git local-ci run`.
- With Orca installed and the project in it, the worktree becomes a card that shows the result.
