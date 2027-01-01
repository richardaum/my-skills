---
name: pending-decisions
description: Use when work reaches a decision that someone has to make, in any subject (code, design, documents, purchases, planning), when a reply would end with a question or an approval request, when several requests or agents run in one session, after a context summary, and when the user says a question got lost or asks what is still open ("what do you need from me", "what is pending", "decisões pendentes", "o que falta eu decidir", "o que está esperando por mim").
---

# Pending decisions

A decision is either yours to make now or the user's to make later. Yours: make it and say so. The user's: it goes after the user until it is settled, because a question at the end of a message disappears when the next message arrives. That takes one list, a page that shows it, and a notification that stays on screen.

```bash
node "<this skill's folder>/scripts/pending.mjs" <list.md> --project "<name>"
```

Run it every time the list changes, before the reply goes out.

In an Orca chat, each new item is recorded as asked by the chat that runs the script (`ORCA_AGENT_SESSION_ID`, written as a `Session: orca_session_id:...` detail), so run it right after adding yours, before another chat does. That is where the page sends the answer.

An item already listed without a session stays without one, and the page says to answer it in the chat. If this chat created it, record it by number, repeating `--item` for each:

```bash
node "<this skill's folder>/scripts/pending.mjs" <list.md> --project "<name>" --item 7
```

Without `ORCA_AGENT_SESSION_ID`, pass `--session orca_session_id:<id>` with the exact session. Never claim another chat's item or guess a session; an item recorded for another chat is refused.

## 1. Who decides

For each open decision, including the ones asked earlier without an answer, take the first row that matches:

| The decision | Do |
| --- | --- |
| Already settled by the user's request, an earlier answer or a written rule | Follow it |
| Has an answer you can look up, measure or test | Find out |
| Can be undone cheaply and fits what the user asked for: a color, a wording, an order, a draft | Yours, even if you already asked it: decide, do it (or queue it) and say what you chose. It never goes on the list |
| Can't be undone, costs money, exposes something, affects other people or changes the goal | The user's: list it |
| Depends on taste or facts only the user has, and a wrong guess wastes real work | The user's: list it |

A step only the user can take (sign, pay, log in) goes on the list when it has a deadline or blocks work. "Have a look and tell me if it is good" is not a decision: leave it out.

## 2. How to ask

Each item can be answered without reading the rest of the conversation:

- the decision, as a question or an action
- the options, with your recommendation first and its reason in a few words
- the deadline, if there is one
- what happens without an answer; choose a safe default, so that work goes on

## 3. One list

One Markdown file: the one the project already uses for this, else `docs/memory/pending-decisions.md` when that folder exists, else the memory folder of your tool. The script reads the section below and refuses a line it can't read, so keep the format:

```markdown
Next number: 9

## Waiting on the user

- **7.** Which database plan?
  - A: US$ 20 a month (recommended: covers a year of growth)
  - B: US$ 50 a month
  - Without an answer: it stays on the free plan, which is 90% full.
- **8.** Sign the venue contract
  - By: 12 May
  - Where: https://example.com/contract
  - Without an answer: the date is released to someone else.
```

- In Portuguese: `## Esperando você`, `Até:`, `Onde:`, `Sem resposta:`. The heading sets the language of the page and the notification. Nothing open: `Nothing.` or `Nada.`
- An item without options is a task, and the page offers "Done".
- A number belongs to one item forever, so "7: A" is a complete answer.
- A settled item leaves the list. If the decision will matter again, write it with its reason where the project keeps its rules, and don't ask it again.
- Read the list when starting, after a context summary, and when the user asks what is open.

## 4. Page and notification

| When | The script |
| --- | --- |
| The list has a new item | Shows the notification. The page opens only when the user clicks it |
| An item changed or left | Updates the page and the schedule, without interrupting |
| The list is empty | Removes the notification |
| The user asks to see it: add `--open` | Opens the page |

- **Page:** a loopback-only local page, deadlines first. One tab per list: an open page reloads itself when the list changes, and a new one (from a click on the notification) closes the older one, keeping what was marked or typed. It closes itself once every answer was accepted. The user picks answers and presses "Send answers"; each chat gets a single message (`orca agent send`) with all the answers to the items it recorded, one per line: `7: A`. A successful send means Orca accepted it, not that the agent has read it. The local server remains running after the script exits. On Windows the script registers it to start at login, using a stable address and token so saved notification links continue to work after restart. A server running older code is replaced on the next run. Port 37931 must be available; if another program occupies it, the script reports an error.
- A random capability in the page URL, same-origin checks and loopback binding protect the endpoint. Keep the URL private. Delivery status is recorded under `~/.pending-decisions/`: the same answer to the same question is never sent twice, even when the first send failed or was interrupted (marked uncertain). A different answer, or a question that was rewritten, goes through. Check the original chat before resolving an uncertain delivery; never delete its status just to retry without checking.
- **Notification (Windows):** stays on screen until the user acts. It says only how many decisions are waiting and the project, never what they are. Clicking it opens the page, and "Remind me later" brings it back in 15 minutes, 1 hour or 4 hours. If closed, it returns at 9:00 on each of the next 3 days; each run starts the 3 days again. Windows keeps the notification schedule. A small local service stays running while the user is signed in so the page can send answers; it starts again at login.
- On macOS and Linux there is only the page, which opens by itself for a new item. Say so to the user once.
- When the project has its own reminder for this list, use that one, so that the user isn't notified twice.

Reminding is work for the script or the product, never for an agent kept awake or polling: that spends the user's tokens.

## 5. Every reply ends with the list

The last thing in the reply is this block, in the user's language ("Esperando você" in Portuguese):

```markdown
**Waiting on you**
- **8.** Sign the venue contract by 12 May. Without it, the date is released.
- **7.** Database plan: A (US$ 20, recommended) or B (US$ 50)? Until then it stays on the free plan.
```

- Deadlines first. Questions appear in this block only, not in the middle of the text.
- Nothing listed: `**Waiting on you:** nothing.`
