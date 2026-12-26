---
name: measuring-work-time
description: Use when AGENTS.md, CLAUDE.md or the user asks to measure work time, time each stage or report where the time went ("time table", "bottleneck", "how long did each step take", "medição de tempo", "tabela de tempos", "gargalo", "degradação"). Load it before starting the work, not at delivery.
---

# Measuring work time

Stages are marked while the work happens. The delivery mentions time only when a command degraded: it took much longer than it usually does in this project.

## Marking

One log per task, in the session's scratch folder. Each mark closes the previous stage and opens the next:

```bash
T="node $HOME/.claude/skills/measuring-work-time/scripts/stages.mjs"
LOG="<scratch folder>/stages.jsonl"

$T mark "$LOG" "implementation"
$T command "$LOG" "check" && pnpm check
$T mark "$LOG" "fixes"
$T command "$LOG" "check" && pnpm check
$T report "$LOG"
```

- `command`: a check, test suite, build or deploy. It is compared with its own history, so use the same name in every task. Commands run at the same time are one stage ("check + screenshots").
- `mark`: everything else (reading, implementation, fixes, waiting for the user). Its duration depends on the task, so it is never compared.
- Chain each mark to a command you are about to run anyway. Shell variables don't survive between calls: write the full paths.
- Run `report` once per delivery, from inside the project. It also saves the history.

## Reporting

| `report` prints | In the delivery |
| --- | --- |
| `No degradation.` | Nothing about time |
| One line per degraded command | One sentence per line, in the user's language: the command, its time now, its usual time, the cause if you saw it, and what to do |

Example: "`check:full` took 4 min 49 s in 4 runs, usually 1 min 10 s: lint errors in new tests forced the repeats. Next time I run lint alone first."

If the cause wasn't seen, say it is unknown.

When the user asks where the time went, run `report "$LOG" --full` instead and show its table.
