---
name: unslop-ui
description: Use when creating, changing or reviewing any user interface (HTML, artifact, widget, app, WPF window, dashboard, form, list, landing page) or its texts, and when the user says a screen looks AI-generated, generic, cluttered or "slop" ("unslop", "deslop", "make it cleaner", "cara de IA", "tá poluído", "deixa mais limpo").
---

# Unslop UI

Every element on the screen must help the person understand or act. Anything that is there only to decorate, explain the obvious or look important goes.

This skill cuts the excess; `frontend-design:frontend-design` sets the visual direction (typography, color, composition). Use both: cutting alone leaves a screen clean but generic. The user's request and the project's visual standard override the rules here.

## How to use

1. **Before designing:** look at how 2 or 3 real apps solve the same screen and copy the structure they share. Example: at checkout, the total sits right above the pay button.
2. **While building:** follow the tables below.
3. **Before delivering:** look at the finished screen (a screenshot, if possible) and check it against every table row. Then cut in two passes, asking of each element "does anyone use this to decide or act?":
   - first the blocks: greeting, stat cards, supporting text;
   - then the details that are left: metadata repeated on every row ("Booked 3 days ago on the website"), unused controls.
   - After deleting, close the gap left behind.
4. **If the screen changes on its own** (loads, opens, expands, scrolls): watch the whole sequence, not just the final state. The signs in the behavior table only show up along the way.

## Text

| AI tell | Do this |
| --- | --- |
| Subtitle, help text or footer that repeats the label ("Choose the account you would like to export from") | Just the label. Help text appears when it prevents a mistake the label doesn't |
| Slogan in place of a name ("Sleep well tonight", "Your files, finally free") | The name of the thing: "Backups", "Files" |
| "Submit", "OK", "Confirm" or "Let's go!" button | Verb and object: "Send invite", "Create term", "Archive class" |
| Eyebrow label above the title ("• POTTERY, REIMAGINED") | Just the title |
| `¶`, `§ 1`, em dashes, ellipses, and quotes around button names | Titles without markers and ordinary punctuation: comma, period |
| Invented number ("10,000+ customers", "99.9%", "10x faster"), even more so with a counter climbing from zero | A sample of the product itself ("Rye bread, 2 left") or real data, with no counter |

## Visual

| AI tell | Do this |
| --- | --- |
| Colored left border on cards and rows | Background or spacing to separate them |
| Purple and pink gradient, glow, colored shadow | Solid color. Gradient only when it is part of the brand |
| Emoji as icons (💰 🚀 ⚙️) | A single icon set with a consistent stroke |
| Pulsing dot on every row, plus a "Live" badge at the top | Dot only on the item happening right now, next to its action ("Join"). It may pulse, respecting `prefers-reduced-motion`. The top badge goes |
| Status badge on every row | Badge only on the exception ("Delayed"), and the row text explains it ("Arrives Dec 29, was Dec 24"). The normal state goes in the text alone ("Delivered Dec 18") |
| A different font size for each text | Three sizes: title, information (bold) and supporting text (gray). The screen's main piece of data keeps its emphasis |
| Crooked element, element off the margin, or text off-center inside a button | Everything on the same margin line; text at the exact center of the button, horizontally and vertically |

## Behavior

| AI tell | Do this |
| --- | --- |
| Modal that opens another modal ("New event" → "Add guests" → "Create group" → "Discard?") | Solve it inside the first one: a field that suggests names as the person types and keeps the chosen ones there. If it doesn't fit, an expanding section or another page |
| Only the "View" link is clickable on the row | The whole row clickable, with an always-visible chevron and a background on hover. If the row has other buttons, they stay separate |
| Image or data arrives and pushes the button down just as the person clicks | A neutral block at the final size from the start (`aspect-ratio`, minimum height); the content appears inside it and nothing moves |
| Loading in stages: blocks, then "No messages yet", then bars, then the list | A single skeleton with the same layout as the final row (photo, name, text, time), swapped only once. The empty state appears only after the response |
| The list grows, the thick system scrollbar appears and pushes the page | A thin, visible scrollbar that doesn't change the content width (`scrollbar-width: thin` with `scrollbar-gutter: stable`) |
| Toggle, checkbox and select for the same kind of choice | One component per kind of choice, reused from the project |

## Where not to cut

- **Filters, search and totals:** they stay when the real list runs past one screen or when someone decides based on them. Judge with the real volume of data, not with the 4 items in the example.
- **Accessibility:** field labels, visible focus, contrast, alt text and error messages always stay.
- **Warning before an irreversible action:** say what will be lost before deleting or sending.

## Example

Before:

```html
<div class="card" style="border-left:4px solid #8b5cf6">
  <span class="eyebrow">• SECURITY</span>
  <h3>🔒 Sleep well tonight</h3>
  <p>Backup protects your files by copying everything to a safe place.</p>
  <span class="badge green">Up to date</span>
  <button>Confirm</button>
</div>
```

After:

```html
<div class="row">
  <div>
    <h3>Backups</h3>
    <p>Last backup today at 2:10 AM</p>
  </div>
  <button>Back up now</button>
</div>
```

## Source

"How to unslop your UI" videos by @gkurttech: [part 1](https://x.com/gkurttech/status/2136014514784989589) and [part 2](https://x.com/gkurttech/status/2136422260567314558). The "Where not to cut" section and the exceptions in the tables are additions; they are not in the videos.
