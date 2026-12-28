---
name: frontend-architecture
description: "Use before creating, moving or changing files in a web frontend, with or without a framework: which folder a file belongs in, which folders may import which, where state lives, how to handle responses that arrive out of order, and when something becomes a shared component. Also use when asked to reorganize a frontend's folders."
---

# Frontend architecture

Where code goes and who may depend on whom. For styling and visual direction, use the project's own rules. When the
project already has a documented structure, follow it: this skill fills the gaps.

## Folders by subject

Group files by what they are about in the product (`orders/`, `catalog/`, `checkout/`), not by technical type
(`components/`, `hooks/`, `services/`). A change to one subject should touch one folder.

| Folder           | What lives in it                                                            |
| ---------------- | --------------------------------------------------------------------------- |
| core (one)       | The product's data with no screen: store, API client, live updates, types   |
| root             | The entry point that wires the parts, and the few things every subject uses |
| one per subject  | Its screens, its screen-only state and its texts                            |
| shell (optional) | Settings, sign-in, help: the app around the subjects                        |

- No `utils/` or `helpers/`. A name that says nothing collects everything. Name the file after what it does and put it
  in the subject that uses it.
- No subfolders until a folder is hard to scan. A new subject earns a folder once it has more than one file.
- Only what several subjects use goes in the root.
- Tests mirror the source folders. Browser and full-screen tests can stay together.

## Who imports whom

Put the folders in one order, from the core to the entry point. Each folder imports only the ones declared before it:

```text
core → root helpers → catalog → orders → checkout → shell → entry point
```

When a folder needs one declared after it, choose one:

1. Move the shared piece down, into the earlier folder.
2. Let the entry point pass a function in, so the earlier folder never knows who answers.

Never add a cycle "just for a type". Keep the order as a table inside a test or a lint rule that reads the real imports
and fails on anything outside it. A rule that lives only in a document gets broken without anyone noticing.

```ts
const MAY_IMPORT: Record<string, string[]> = {
  core: [],
  catalog: ['core'],
  orders: ['core', 'catalog'],
};
```

## Where state lives

- **Server data:** one store or query cache. Screens read from it and ask it for actions. They don't keep copies.
- **Screen-only state** (open panel, selected tab, draft): next to its subject, apart from the drawing code, so it can
  be tested without a DOM.
- **What must survive a reload:** the URL when it should be shareable, `localStorage` otherwise. Receive the storage as
  a parameter so tests can replace it.
- Derive what can be computed. Don't store it.

## Responses out of order

Two requests can answer in the opposite order. An old answer must not undo a newer one, and that includes old errors.

```ts
export function latestOnly() {
  let last = 0;
  return () => {
    const mine = ++last;
    return () => mine === last;
  };
}

const begin = latestOnly();

async function load() {
  const isCurrent = begin();
  try {
    const items = await api.items();
    if (isCurrent()) store.items = items;
  } catch (error) {
    if (isCurrent()) store.error = error;
  }
}
```

A write or a live update that lands while a read is in flight also makes that read old: call `begin()` there too. Test
it with two promises you resolve by hand, in reverse order.

## When something becomes a shared component

Move it to the shared UI package when it repeats on screen **and** knows nothing about the product: no store, no API, no
subject types. It takes data and functions and reports events. What only one screen uses stays in its subject, even if
it looks reusable.

## Reorganizing an existing frontend

1. Write the from/to map and the import order first. Look for cycles on paper.
2. Untangle the symbols that would create a cycle, in their own commits.
3. Move one folder per commit: only moves and import paths, no behavior change. Type-check each one.
4. Add the test that locks the order, then run the full checks and the browser tests.
5. Fix the paths that types don't cover: scripts, build configuration, dynamic URLs and docs.
