---
name: ui-proposals
description: Use before creating or changing any user interface (new screen, component, layout, page, app, widget, HTML, artifact, dashboard, form, or a small visual adjustment), and when the user asks for UI options, mockups or a redesign ("propostas de UI", "opções de tela", "redesenha", "muda o layout", "cria uma tela").
---

# UI Proposals

The user picks the UI before it exists. Every new UI or UI change is first proposed as 2 or 3 distinct options on an HTML page, and the real code is touched only after the user approves one. A small change is not an exception: it gets a short page with 2 options.

## Steps

1. **Goal and context.** Write down what the UI is for: who uses it, where, on which device, and what they need to do there. Read the project's UI rules, tokens and components. For a change, screenshot the current screen. For a new screen, look at the screens around it.
2. **Size it.** It is **complex** if it is a new screen or flow, reorganizes a layout, adds a component with several states or interactions, shows data in a new way, or the user asked for research. Complex work requires references (next section). Otherwise go to step 3.
3. **Load the design skills** before drawing or writing any HTML: `frontend-design:frontend-design` and `unslop-ui`, both mandatory, plus `good-css`. They apply twice: to each proposed UI and to the proposals page that holds them.
4. **Draw the options.** At least 2, 3 when there is a third real direction. They differ in structure or interaction (where things are, how the person gets the task done), not only in color, font or corner radius. All use the same realistic content and the target device width. Every step back inside a screen or dialog (back arrow, "cancel", a sheet over another) is also the browser's and the phone's back button, one layer at a time: in the app, and in the interactive proposal on the page.
5. **Combine, when it pays off.** A mix of the best parts is its own extra option: with 2 options, the mix is the 3rd. The originals stay on the page.
6. **Judge each option against the goal** from step 1, as pros and cons. "Looks modern" is not a pro; "the total stays visible while the list scrolls" is. Check each one for convolution (extra steps, extra elements, a new pattern the person has to learn) and simplify or state it as a con. If an option doesn't meet the goal, fix it or replace it.
7. **Build the page**, open it for the user and look at a screenshot yourself first.
8. **Ask which one**, then stop. Implement only after the answer. Changes the user asks for go back to the page.

## References

Search Pinterest, Dribbble and existing apps that solve the same problem. Open the images and screens and look at them: a search result title is not a reference. An option can follow one reference or combine several.

**Login wall, captcha or block: tell the user, name the site and wait, so they can log in.** Don't silently skip the site, and don't describe a reference you haven't seen. If the user says to go on without it, say so on the page.

## The HTML page

A local file, outside the project's source, in the user's language. Publishing it anywhere needs the user's permission.

The page is a UI too, so design it with the skills from step 3. Its frame (titles, tabs, pros and cons) is visibly separate from the proposals, so nobody takes a part of the page for a part of a proposal.

**The user must never wonder which proposal is which.** Give each a number and a short name that says what sets it apart ("2 · Bottom bar"; for a mix, "3 · Mix of 1 and 2"). That same label sits right above its rendering, stays in view while the user scrolls or switches tabs, and is what the pros and cons, the references, the recommendation and your question in chat call it. The current screen is labeled "Today", with no number. Numbers don't change between rounds: a dropped option's number is not reused.

In this order:

1. **Goal and context**, in one or two lines.
2. **Today** (changes only): the screenshot of the current screen.
3. **Options**, side by side or in tabs, each rendered as real UI (not described, not a wireframe of boxes), with:
   - pros and cons against the goal;
   - **Breaks the pattern**, when it departs from the project's or platform's convention: what departs and what the person gains. Keep it only if the gain is clear and relevant.
   - which references it came from.
4. **References** (when searched): link to each one and what was taken from it ("the sticky summary at the bottom", not "inspiration").
5. **Recommendation**: which one and why, in one or two lines.

## Self-learning

This skill learns from the user. When they ask for or correct something that would also apply to another screen in another project, **edit this file in the same turn**, without asking first, and apply it to the current work.

| The user says | Where it goes |
| --- | --- |
| "Always show the mobile version too" | This file |
| "I can't tell which option is which" | This file |
| "Make this header green" | Nowhere: it is about this screen only |
| "In this app, actions stay at the bottom" | The project's own rules, not this file |

If you can't tell whether it is general, ask.

How to edit:

- Write the rule in the section it belongs to, not in a growing list at the end. Replace a rule it contradicts, and merge one that repeats it.
- State it in general terms. No project names, personal data or screen details: this file is shared across projects and may be public.
- Keep the file in its current language and short.

**Then tell the user**, at the end of your reply: `ui-proposals updated: <what changed, in one line>`. Never edit it silently.

## Common mistakes

| Mistake | Instead |
| --- | --- |
| "It's just a button, I'll change it directly" | 2 options on the page, then wait |
| Three options that are the same layout restyled | Change the structure or the interaction |
| Dark mode and light mode counted as 2 options | Themes are not options |
| Every option has only pros | Name what each one costs |
| Options drawn with the skill's own look, ignoring the project | Start from the project's tokens and components |
| Implementing the recommended option while waiting | Wait for the answer |
