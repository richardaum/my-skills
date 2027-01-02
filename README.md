# my-skills

Skills I use with Claude Code and other coding agents.

| Skill | In a tweet |
| --- | --- |
| [available-browsers](available-browsers/SKILL.md) | Your agent doesn't know which browsers it can drive. This one lists Orca's browser, a separate Chrome over CDP and Playwright, with the commands and when to use each. |
| [backend-architecture](backend-architecture/SKILL.md) | Shows your agent where to put backend rules, HTTP contracts, database work and integrations in a TypeScript/Node project, with examples that work across frameworks. Made by We Are Singular. |
| [download-instagram](download-instagram/SKILL.md) | Send your agent an Instagram link and get the video in your Downloads folder. It can also extract the audio or hand it to transcribe-audio for the text. Runs on yt-dlp, no login needed for public posts. |
| [ext-international-invoice](ext-international-invoice/SKILL.md) | Fills in Brazilian invoices for exported services at Ext. Contabilidade, with a TechFX rate when you need an estimate. It never makes up tax data, and it only issues the invoice when you say so. |
| [frontend-architecture](frontend-architecture/SKILL.md) | Tells your agent which folder a frontend file belongs in, who may import whom, where state lives and how to stop an old response from undoing a new one. Works with or without a framework. |
| [frontend-design](frontend-design/SKILL.md) | Makes your agent choose a real visual direction, with its own type, color and layout, before it writes any UI. For screens that don't look like a template. Made by Anthropic. |
| [local-ci](local-ci/SKILL.md) | GitHub Actions without GitHub: every commit on main is tested in the background on your own machine. It stays quiet until main breaks. This skill teaches your agent to connect a project and read the result; the program it drives is separate, and not published yet. |
| [measuring-work-time](measuring-work-time/SKILL.md) | Times the agent's work stage by stage and stays quiet while things are normal. It speaks up only when a check, test suite or build takes much longer than it usually does in that project. |
| [mobile-native](mobile-native/SKILL.md) | The small CSS and meta-tag fixes that make a web app feel installed on a phone: stuck hover, inputs that zoom, safe areas, pull-to-refresh. Made by Emil Kowalski. |
| [orchestrating](orchestrating/SKILL.md) | Rules for an agent that delegates to other agents with Orca: when to use Claude and when to send a well-directed piece to Codex to save Claude tokens, which model and effort for each task, how to write the brief, at most 4 at once, and when to reuse a worker instead of starting a new one. |
| [pending-decisions](pending-decisions/SKILL.md) | Your agent asks something, you send another message, and the question is gone. This one decides what it can, puts what is yours on a page with buttons to answer, and leaves a Windows notification on screen until you do. |
| [project-standard](project-standard/SKILL.md) | One standard for every project: agent rules, a log of learnings, lint with a complexity limit of 10, mostly integration tests and browser checks. A script tells you what is still missing. |
| [reddit-search](reddit-search/SKILL.md) | Ask what people say on Reddit and your agent searches it, reads the threads and answers with links and dates. It uses Orca's built-in browser with your own login, so no API key. It only reads. |
| [transcribe-audio](transcribe-audio/SKILL.md) | Turns voice messages, recordings and videos into text with timestamps, using Whisper large-v3 on your own machine. Uses the GPU, or the CPU if there isn't one. Nothing is uploaded. |
| [ui-proposals](ui-proposals/SKILL.md) | Your agent shows 2 or 3 different UIs on one page, with pros, cons and references, and waits for your pick before touching the code. |
| [unslop-ui](unslop-ui/SKILL.md) | Your UI looks AI-generated? This skill lists the tells, from purple gradients to a badge on every row, and what to do instead. Cut whatever doesn't help someone understand or act. |
| [web-design-guidelines](web-design-guidelines/SKILL.md) | Reviews UI code against Vercel's Web Interface Guidelines and answers with file and line. My copy follows the UI language for capitalization and drops the ellipsis in placeholders. |
| [web-search](web-search/SKILL.md) | One search tool fails and your agent gives up or answers from memory. This one gives it an order: WebSearch, Orca's browser, a separate Chrome over CDP, then Playwright, using the first that works. Needs available-browsers. |

## Install

Copy the skill's folder to `~/.claude/skills/`.
