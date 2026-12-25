---
name: orchestrating
description: Use when the user asks to orchestrate, delegate, parallelize or split work across workers, subagents or Orca chats ("orchestrate", "orchestrator", "workers", "in parallel", "delegate"), or when about to choose a model or effort for a delegated agent, reuse a worker, or write a worker brief.
---

# Orchestrating

Rules for orchestrating Claude agents with Orca. Requires the `orca` CLI. The mechanics of `worker-start`, mail, parallelism and recovery are in Orca's own guide: read `orca skills get orchestration` before the first worker. Where that guide and this skill disagree, this skill wins.

## 1. Before the first delegate: check your own model

The recommended setup for orchestrating is **Opus, effort `high`**. Read your model in the system prompt and your effort with `echo $CLAUDE_EFFORT`.

- **Below** (Haiku or Sonnet, or effort `low` or `medium`): stop before launching anything. State the current setup and the recommended one, and ask whether the user will switch and reply "go", or wants to continue as is. After the answer, read both again, say what you read and continue. Ask once per session.
- **Equal or above** (Opus or Fable, `high`, `xhigh` or `max`): continue without comment.

## 2. Who does the work

| Work | Use |
| --- | --- |
| A few calls, or a target you already know | yourself |
| Reading and research | subagent (`Agent` tool) |
| Changing code, or work the user wants to follow | Orca worker (`orca orchestration worker-start`) |
| Handoff with nothing expected back | `orca agent launch --surface chat` |

## 3. Model and effort of the delegates

Always pass a model and an effort, whatever your own are. For the Orca guide's rule ("`--model` only if the user names it"), this table counts as the user naming it.

| Task | Model | Effort |
| --- | --- | --- |
| Search, broad reading, mechanical collection | Haiku | `low` |
| Implementing from a clear spec, tests | Sonnet | `medium` |
| Designing, debugging hard problems, reviewing | Opus | `high` |

- Fable only when the user asks for it. A model or effort the user asked for applies, without comment.
- A skill or protocol that sets the model of its own agents beats the table.
- In `orca`, use the exact ids listed by `orca agent models --agent claude`; the form depends on the provider. `--effort` requires `--model`. In the `Agent` tool, use the alias (`haiku`, `sonnet`, `opus`).
- On a 429 (rate limit or budget), tell the user; don't switch models silently.

## 4. Quantity and parallelism

- Launch the minimum that solves it. At most 4 at the same time.
- In parallel only when they don't edit the same files.

## 5. Brief

Write it to a file and pass it with `--spec-file`. The delegate hasn't seen the conversation.

```text
Goal: <result and why>
Files: <what to read, what may be edited>
Already ruled out: <what not to redo>
Constraints: no commit or push unless stated here; don't touch .superpowers/ or the plan's checkboxes
Done when: <evidence that proves it>
Deliver: <report format>
```

- If it needs the app running: tell it to use Orca's browser (`orca tab`, `goto`, `eval`, `snapshot`, `screenshot`), never Playwright; the dev server must be up; never type credentials; shrink a screenshot before `Read`. Without this, the agent opens Playwright's Chrome, which has no session, and gets stuck at the login screen.
- With `agent launch` only: include the orchestrator's `orca_session_id` (`orca agent list --json`) and ask for the report, blockers and questions through `orca orchestration send --to orca_session_id:<id> --type status|question --subject '<title>' --body-file <file>`. With `worker-start` the report comes back on its own (`worker_done`).

## 6. Context management

- Read the worker's report, not the whole diff. Redo a check only when there is a gap or a contradiction.
- After launching, end your turn. No polling: Orca wakes you up.
- Long text goes in a file (`--spec-file`, `--body-file`).
- Decisions made with the user go into a single Markdown file (the decision, why, what it departs from, whether anyone needs to know). The user decides later whether it deserves a comment on the ticket.
- When following `superpowers:subagent-driven-development`, plan progress goes only in its ledger, written by you after verifying the commit.

## 7. Reusing a worker

- Follow-up on the same work goes to the same worker, even one that has finished: `orca orchestration send --to dispatch:<id> --subject '<task>' --body-file <file>`. For an `agent launch` chat: `orca agent send`.
- New worker: independent review, unrelated subject, parallel work, or a request to start from scratch.

## Orca CLI

- **A quoted `orca agent send` message can't contain backticks or nested quotes**: the shell runs the backticks as a command and the message arrives cut off. Write it to a file and send "read <path> and do it" (the chat doesn't have the history of the earlier text, and `orca agent read` on a finished chat returns no items).
- **`orca agent launch --agent claude --surface chat --model <id> --effort <level> --prompt ...`** opens the chat without stealing focus; `orca chat rename --session orca_session_id:<id> --name ...` names it.
- **The CLI can't close a chat, only the UI can**: `orca computer get-app-state --app Orca --no-screenshot --json`, find `sortable <title> Close tab <title>` in `result.snapshot.treeText` and `orca computer click --app Orca --element-index <n> --mouse-button middle`. Only the tabs of the entry open in the sidebar show up: click the chat's entry and go back afterwards. Read the tree again before each click (the indexes change) and match the exact title. `terminal close` on a chat handle answers `terminal_handle_stale`. An agent in a terminal is closed by its handle (`orca terminal close --terminal <handle> --tab`).
- **Orca's browser, the user's Chrome and a CDP Chrome have separate logins.** The Orca browser profile starts empty. Check which one has the session before handing the work to a chat.
