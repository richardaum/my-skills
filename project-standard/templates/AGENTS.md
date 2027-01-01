# <project name>

<What it is and who it is for, in one or two sentences.>

## Commands

```
pnpm dev
pnpm check      # lint, types, complexity, format and tests; must pass before any delivery
pnpm test:e2e   # main flows in the browser; run it when a screen or flow changes
pnpm format
```

## Learnings

`docs/learnings/` keeps what the project has already taught.

- **When starting a task:** read the index in `docs/learnings/README.md` and open the ones that touch the subject.
- **When finishing a task:** ask "what did I discover that would have saved time had I known it?". Hidden causes, unexpected behavior of a tool or API, assumptions that turned out wrong and corrections from the project owner all count. If there is an answer, record it without asking for permission, in the format given in the index. If there is already one on the subject, update it.
- **Promote the rule to the strongest place that fits:** a test or lint rule that prevents the mistake; if that isn't possible and it applies to every task, a line in "Rules" in this file; otherwise, it stays only in the learning.
- **Delete** a learning that is no longer true, along with the rule it produced.
- **The final message of every task ends with the line** `Learnings: <files created, changed or deleted, and where the rule was promoted to>` or `Learnings: none`.

## Rules

- <Delete this rule if the project has no TypeScript/Node backend.> Read [`backend-architecture`](.claude/skills/backend-architecture/SKILL.md) before creating or changing any backend code, including small fixes. Follow the project's own conventions where they differ.
- <Delete this rule if the project has no UI.> Invoke the skills `/frontend-design:frontend-design` and `/unslop-ui` before creating or changing any UI (page, component, style, HTML), including small fixes.
- Maximum cyclomatic complexity is 10. If a function goes over, split it; don't raise the limit or turn the rule off.

## Tests

Testing trophy: most tests are integration tests.

- **Integration (most of them):** the whole screen, route or command, used the way a person uses it. Query by role, label or text; a test id only when there is no name, never a class.
- **Unit (few):** only dense logic that integration doesn't cover well.
- **E2E (one per main flow):** the real app in the browser, also for what only a browser shows: touch, focus, scrolling, measurements.
- **Only necessary tests.** Each one catches a failure that whoever uses it would notice and that types, lint and the existing tests don't catch. If an existing test already goes through the same path, add the check to it.
- **No overlap.** One behavior, one layer: the cheapest that can see the failure. E2E doesn't repeat what integration checks, and a shared step such as login is tested once.
- **Before deleting a redundant test,** read what both check; a similar name doesn't prove overlap.
- Mock only the external boundary: network, clock, paid service.
- Tests never use the network, a real device or account, the system scheduler or the user's own data folder.
- Wait for a condition, never for a fixed time.
- A bug fix starts with a failing test: extend the one that should have caught it, or write a new one if there is none.
- `pnpm check` doesn't run e2e. If you create or change an e2e test, run that file before delivery. If you change what a control does, search the e2e tests for its name and run the files found.
- The second time the same file fails and then passes on a retry, fix it as its own task.
- <Delete this rule if `check` runs every test.> `pnpm check` runs only the affected tests, and CI runs them all. A test that reads files or starts a process without importing the code is called by name in `check`.
- <Delete this rule if the project has no test cache.> Anything that changes a test's result is declared as an input of the cache. If a result looks wrong, run it again without the cache.

## Documentation

Search the `.md` files with qmd, in the `<name>` collection:

```
qmd search "<words>" -c <name>        # fast, by word
qmd query "<question>" -c <name>      # by meaning
qmd update && qmd embed -c <name>     # after changing any .md
```

The collection points to the main folder: changes made in another worktree only show up after the merge.

## Browser validation

- A screen or flow change is checked in a headless browser before delivery: Playwright with the installed Chrome.
- First, an e2e test that confirms what the person sees. One-off scripts are only for what a test can't judge, such as appearance, and stay out of the repository.
- A visible window only when the page asks for a login. The person types the password, never the agent.
- Close the browser and the server when done.
