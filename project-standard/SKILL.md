---
name: project-standard
description: Use before creating or changing any file in a project, new or existing (feature, bug fix, refactor, test, UI, docs, notes), unless its AGENTS.md or CLAUDE.md already mentions docs/learnings. A project with no AGENTS.md counts. Also use when starting a project from scratch ("new project", "create an app", "set up the structure", "scaffold") and when the user asks to apply, check or update the project standard ("apply the standard", "what is this project missing?").
---

# Project standard

One standard for all of the user's projects, new and existing. A skill only acts when it is loaded, so this one **installs** the rules in the project (`AGENTS.md`, configuration, hooks, commands), and from then on the project enforces them.

`<skill>` below is the folder this file is in.

## Which situation you are in

| Situation | What to do |
| --- | --- |
| New project or empty folder | "Install", before the first feature |
| Existing project, with some other task requested | "Working in a project that doesn't have the standard yet" |
| Request to apply the standard to an existing project | "Adopting it in an existing project" |
| Someone else's repository, cloned or forked | nothing: that repository's rules apply |

## Working in a project that doesn't have the standard yet

The requested task comes first, and the diff contains only that task. These rules already apply, with nothing to install:

- **Tests:** whatever changed gets an integration test, written through what the person uses. Unit tests only for dense logic. Use the test tool the project already has.
- **Complexity:** a new or changed function stays at 10 or below.
- **UI:** invoke `/frontend-design:frontend-design` and `/unslop-ui` before writing or editing any interface, even for a small change.
- **Screen or flow:** check it in a headless browser. If the project has e2e tests, add the case there.
- **Search:** graphify if `graphify-out/` exists; qmd if `qmd collection list` includes the project's folder.
- **Learning:** if you discovered something that would have saved time had you known it (hidden cause, unexpected behavior, assumption that turned out wrong, correction from the user), record it in `docs/learnings/` without asking for permission. If the folder doesn't exist, create it from `templates/learnings-README.md` and copy the "Learnings" section of `templates/AGENTS.md` into the project's rules file.

The final message ends with these two lines:

```
Learnings: <files and where the rule was promoted to, or "none">
Project standard: missing <items you noticed are missing>. Want me to apply it as a separate task?
```

## Adopting it in an existing project

First read the rules file, the ADRs, `package.json` and the tests. What the project has decided beats this skill: an equivalent (Puppeteer, `node:test`, npm, another command name, a limit below 10) counts as done and is not replaced.

1. `node <skill>/scripts/check.mjs <project>` shows what is missing. Install only that, following the steps in "Install".
2. The working tree must be clean. Work on a branch. If `git worktree list` shows other worktrees, warn the user before formatting everything, because the formatting will conflict with the work in them.
3. One commit per subject. The project-wide formatting goes alone in its own commit, with no logic changes.
4. **Old code above the limit is not rewritten now.** Files that already violate it go into a list of exceptions, which only shrinks; everything else obeys the limit from now on:

```json
"overrides": [{ "files": ["src/legacy.ts"], "rules": { "eslint/complexity": "off" } }]
```

   Record in `AGENTS.md`: "When you touch a file on the exceptions list, reduce its complexity and take it off the list." Do the same for any other rule that flags a lot of old code.
5. Add the missing sections to `AGENTS.md` without rewriting the existing ones. If the project only has `CLAUDE.md`, use that. For a TypeScript/Node backend or a UI, also check the skills and the mandatory rules in step 3 of "Install".
6. If tests are missing, cover only the main flow for now, with one integration or e2e test. The rest are written as changes happen.
7. Run the checker again and finish with its output and the list of what stayed in the exceptions.

# Install

The project is only ready when `node <skill>/scripts/check.mjs <project>` finishes with no `MISSING`.

| The project | Steps |
| --- | --- |
| Has code | 1 to 7 |
| Only texts, research or notes | 1, 2, 5 and 7 |

If a text project gains code later, do the steps that were skipped.

## 1. Base

1. `git init -b main`. If `git config user.email` comes back empty, ask the user which name and email to use and set them in this repository's **local** configuration. Never make up an email.
2. Create `AGENTS.md` from `templates/AGENTS.md`: replace the `<...>` fields and delete the sections that don't apply. Agent rules live there, not in `CLAUDE.md`.
3. Write in the language of the project's documentation; when in doubt, the language the user writes in.

## 2. Learnings

Copy `templates/learnings-README.md` to `docs/learnings/README.md`. The rules for using it are already in the "Learnings" section of `AGENTS.md`.

If setting up the project already taught something that isn't obvious, that is the first learning.

## 3. Code: lint, format and complexity

For a TypeScript/Node backend, copy the `backend-architecture` folder (including its license) from [my-skills](https://github.com/richardaum/my-skills) into the project's `.claude/skills/`. Make it mandatory in `AGENTS.md` before any backend code change, following the template. The project's own conventions take precedence in a conflict.

For a project with a UI (page, component, widget, HTML report), make `/frontend-design:frontend-design` and `/unslop-ui` mandatory in `AGENTS.md` before any UI is created or changed, following the template. If one isn't installed on the machine, copy its folder from [my-skills](https://github.com/richardaum/my-skills) to `~/.claude/skills/`.

JS/TS, with pnpm:

1. `pnpm add -D oxlint oxlint-tsgolint oxfmt typescript vitest husky lint-staged`
2. `templates/oxlintrc.json` becomes `.oxlintrc.json`, and `templates/oxfmtrc.json` becomes `.oxfmtrc.json`. Maximum cyclomatic complexity: **10**. With React, add the `react` and `jsx-a11y` plugins and the rule `"react/react-in-jsx-scope": "off"`.
3. In `tsconfig.json`, besides `strict`: `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noUnusedLocals`, `noUnusedParameters`.
4. In `package.json`:

```json
{
  "scripts": {
    "lint": "oxlint --type-aware --type-check --deny-warnings",
    "format": "oxfmt",
    "format:check": "oxfmt --check",
    "test": "vitest run",
    "test:e2e": "playwright test",
    "check": "pnpm lint && pnpm format:check && pnpm test",
    "prepare": "husky"
  },
  "lint-staged": {
    "*.{js,jsx,ts,tsx,mjs,cjs}": ["oxfmt", "oxlint --deny-warnings"],
    "*.{json,jsonc,md,css,html,yml,yaml}": ["oxfmt --no-error-on-unmatched-pattern"]
  }
}
```

5. `pnpm exec husky`, and `.husky/pre-commit` with the line `pnpm exec lint-staged`.

oxlint doesn't cover other languages. In Python: ruff for lint and format, with `C901` and `max-complexity = 10`, pytest, and the same checks in a pre-commit hook. In any other language, use the equivalent and keep the limit of 10.

When the linter complains about complexity, split the function. Don't raise the limit or turn the rule off.

## 4. Tests: Kent C. Dodds' testing trophy

Write tests in this proportion from the first one:

| Layer | How many | What it is |
| --- | --- | --- |
| Static | always | types and lint |
| Unit | few | dense logic only: calculation, parser, rule with many cases |
| **Integration** | **most of them** | the whole screen, route or command, used the way a person uses it |
| E2E | one per main flow | the real app in the browser |

- Query by what the person sees or hears (role, label, text). Use a test id only when there is no name; never a class, internal state or private function.
- Mock only the external boundary: network (msw), clock, paid service. The project's own modules run for real.
- Go up to e2e for what only a browser shows (touch, focus, scrolling, measurements) and for one complete path per main flow.
- Wait for a condition, never for a fixed time.
- Start with what does damage when it breaks: the wrong target, a false "done", an exposed secret.
- Tests never touch the real world: no network, real device, real account, system scheduler or the user's own data folder. Point the data folder at a temporary one in the test setup, so a test that forgets still can't reach it.
- A test that passes only when repeated is flaky. The second time the same file does it, fix it as its own task.
- Coverage is optional. If the project measures it, set the minimum (70% is a good start) on the code where a mistake does damage, not on the whole repository.

### Only necessary tests, with no overlap

Before writing a test, answer in order and stop at the first match:

| Question | What to do |
| --- | --- |
| Which failure, noticed by whoever uses it, does this test catch? None | don't write it |
| Do types or lint already catch it? | don't write it |
| Does an existing test already fail when this breaks? | don't write it |
| Does an existing test go through the same path without checking this? | add the check to that test |
| None of the above | write one test, in the cheapest layer that can see the failure |

- **One behavior, one layer.** Integration is the default. Unit covers the many cases of a calculation, and integration then checks one of them, not the whole table again. E2E checks only what integration can't see, plus the main path.
- **Shared steps are tested once.** Login has its own test; the others start already logged in.
- **Not worth a test:** constants, fixed text, code that only passes a value along, the library's own behavior, and whether an internal function was called.
- **A bug fix** first looks for the test that should have caught it, and extends that one. A new test only if there is none.
- **When you touch an area,** remove the tests there that your change made redundant. Before deleting, read what both check: a similar name doesn't prove overlap. Delete only if the one that stays fails for the same breakage.

The number of tests and the coverage percentage are not goals.

### Who runs e2e

`check` doesn't run e2e, so the rules in the template's "Tests" section say who does: whoever changes a control searches the e2e tests for its name and runs the files found.

### Speed: affected tests and cache

The risk is a false green: a cached or skipped test that never saw the change. Add each step only when the previous one is too slow.

| Situation | What to use |
| --- | --- |
| The suite is fast | nothing: run everything |
| The suite slows down everyday work | `vitest run --changed <base>` in `check`, and the whole suite in CI |
| Monorepo, and the whole suite is slow too | Turborepo, with one `test` task per package |

- **The whole suite always runs somewhere,** such as CI on `main`. Without that place, don't use `--changed`.
- **`--changed` follows imports.** A test that reads files or starts another process isn't selected: call it by name in `check`, or put the files it depends on in `forceRerunTriggers`.
- **Everything that changes the result is an input of the cache:** code, dependencies, configuration, environment variables and files read from outside the package. In Turborepo: `globalDependencies`, `inputs` and `env`.
- **A change in a package reruns the tests of whoever uses it.** Import other packages by name and declare them in `package.json`, never through `../../`; `turbo boundaries` enforces it.
- **Keep a command that ignores the cache** (`turbo run test --force`), and use it when a result looks wrong.
- **E2E isn't cached.** Build the app once per run and serve that build to every test file, instead of starting a cold dev server for each one.
- **Recommended: run tests in parallel** when the suite is slow, each test has its own data (its own fake backend, database or user) and the machine has CPU and memory to spare. If tests share data, isolate it first; until then, keep `workers: 1`. Compare the total time before and after, and keep the change only if it is faster and no test becomes flaky. The checker doesn't require it.
- **A test app running next to the real one** has its own port and its own Vite `cacheDir`.

## 5. Search: graphify for code, qmd for documents

Both are optional tools. If one isn't installed on the machine, skip it, delete its section from `AGENTS.md` and tell the user; the checker skips it too.

**graphify**, only with code and **after** husky, because it installs its hooks in whichever folder git is using:

```bash
graphify extract . --code-only
graphify hook install
graphify claude install   # writes its section in AGENTS.md, which must already exist
```

`graphify-out/` goes in `.gitignore`.

**qmd**, in every project, with one collection per project:

```bash
qmd collection list       # the name may already be taken
qmd collection add . --name <name> --mask "*.md,docs/**/*.md"
qmd context add qmd://<name> "<one sentence: what the project is>"
qmd embed -c <name>
```

If the texts live outside `docs/`, use `--mask "**/*.md"`.

## 6. Browser validation

Only if there is a page.

1. `pnpm add -D @playwright/test`. Use the installed Chrome (`channel: "chrome"`), without downloading a browser.
2. Adapt `templates/playwright.config.ts` and take `tests/e2e/**` out of Vitest (`test.exclude`).
3. Cover the main flow with an e2e test that confirms what the person sees and **stays in the repository**. One-off scripts are only for what a test can't judge, such as appearance, and stay out of the repository.

## 7. Wrap-up

1. `pnpm format`, `pnpm check` and `pnpm test:e2e`, whichever exist.
2. First commit, which also proves the pre-commit hook works. Don't push to any remote unless asked.
3. `node <skill>/scripts/check.mjs <project>`. Fix each `MISSING` and run it again.
4. In the final message: what the project does, the everyday command, the learnings recorded and the checker's output.
