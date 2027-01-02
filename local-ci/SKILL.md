---
name: local-ci
description: Use when the user asks for a local CI, for tests in the background on every commit or merge, or to be told when the main branch breaks without GitHub Actions or a server ("CI local", "roda os testes a cada commit", "me avisa se a main quebrar"), when a project has `.local-ci.yml` or its rules mention `local-ci`, before delivering in such a project, and when that CI is red, flaky, paused, not answering or has to be removed.
---

# Local CI

`local-ci` is one program for the whole computer. It watches the main branch of each connected project, tests every new commit in a clone of its own, and notifies only when the branch breaks and when it passes again. Nothing is added to the project's `.git`, and the commit takes no longer.

The project holds two things: `.local-ci.yml` and a section in AGENTS.md or CLAUDE.md. `local-ci help` lists the commands. Never write a hook, a script or a scheduled task for what it already does.

**If `local-ci` is not found**, the program isn't installed here. Its source is the `local-ci` repository, usually in `~/projects/local-ci` (`pnpm install`, `pnpm build`, `node dist/cli.js setup`). `setup` makes it start with Windows: ask the user before running it. Without that folder, tell the user and stop. A terminal opened before the setup only finds the command after it is reopened; until then, use `~/.local-ci/bin/local-ci`.

## Connect a project

1. **Draft:** `local-ci propose` writes `.local-ci.yml` and prints what it doubts and what the project lacks. It is a guess by file names. If it recognizes nothing, the project may have nothing to test: tell the user instead of inventing a check.
2. **Correct it** with the next section: one job per tool, and the files outside git that the commands read, in `copy`.
3. **Prove it:** `local-ci try` runs every job here, without `setup`; `local-ci try test` runs one. A failure for a dependency that `setup` installs is fine. Correct the command for any other failure of the environment. If the code is what is broken, keep the job and tell the user; never drop a job, or change the code you weren't asked to, to get a green round.
4. **Write the section** below in AGENTS.md (or CLAUDE.md, if that is the one the project has), in the language of that file.
5. **Commit both files** on the watched branch, in the way the project commits. Then `local-ci connect`, which needs that commit. If you may not commit, stop here and say so.
6. **Wait for the first round:** `local-ci run`, in the background or with a long timeout, since it can take as long as all the jobs together. Red because of the environment: fix, commit, `local-ci run`.

The section:

```markdown
## Local CI

Every commit on `main` is tested in the background by `local-ci`, with the jobs in `.local-ci.yml`.

- Before changing code: `local-ci status --line`. If it is already red, say so in the delivery, with the commits under suspicion: `git log <last green>..main`.
- Before committing: run only the tests of what you changed. The full run belongs to the CI.
- After committing on `main`: `local-ci run` waits for the result. Red because of your commit: fix it before delivering.
```

Done means `local-ci status` shows a finished round of the newest commit. Tell the user:

- what runs, and the result;
- how they will know: a Windows notification when the branch breaks and when it passes again, and `local-ci open` for the page. None was seen yet; don't break the branch to show one;
- what the project lacks;
- each rule of the project that now repeats the CI, such as "run the full suite before delivering". Leave that rule as it is and ask which one holds.

## .local-ci.yml

What exists in GitHub Actions has the same name and meaning. What doesn't exist here (`uses`, `needs`, `if`, `strategy`, `services`, `${{ }}`) is an error with its line, never ignored.

```yaml
on:
  push:
    branches: [main]
setup: npm ci
copy: [.env.test]
jobs:
  lint:
    steps:
      - run: npm run lint
  test:
    steps:
      - run: npm test
        retry: npx vitest run {file}
  e2e:
    paths: [src/**, e2e/**]
    timeout-minutes: 30
    steps:
      - run: npm run test:e2e
        retry: npx playwright test {file}
```

| Only here | Meaning |
| --- | --- |
| `setup` | Prepares the clone once per round. If it fails, nothing else runs |
| `copy` | Files outside git that a command fails without, one by one, by name. Nothing else outside git reaches the clone. Never the production `.env` |
| `paths` (job) | The job is skipped while nothing there changed since it last passed. For slow jobs |
| `retry` (step) | Repeats one failed test file, in the place of `{file}`. Only for vitest, jest, Playwright and pytest. Without it, the whole step runs once more |

- From the quickest job to the slowest. All of them run, even after one fails; inside a job, the step that fails ends it.
- `bash` by default, on Windows too; `shell: cmd` or `shell: pwsh` when a step needs it.
- Every command ends by itself and changes nothing: no watch mode, no `--fix`.

## Living with it

- **Red:** `local-ci status` has the log and the last green commit; `git log <last green>..<tested>` has the suspects. Read the log, fix the cause in the project, commit, `local-ci run`. Red before your change: find in the suspects the commit that broke it and name it; fix it only if the user asked or it blocks your work.
- **Flaky:** a file failed and passed alone, and the round stays green. From the second time, `status` asks for a fix: do it, or tell the user.
- **Queue:** one round at a time on the whole computer, and only the newest commit of each project waits.
- **Paused:** the user stopped it, to play for example. Don't resume it: say that the commit wasn't tested.
- **The clone** that `status` shows is thrown away in each round. Never work in it.
- **Logs** keep what the commands print, for 7 days, in `~/.local-ci`. If a command prints a password or token, tell the user and take it out of the output.
- **Leaving:** `local-ci disconnect` erases what the CI kept. Then remove `.local-ci.yml` and the section.
