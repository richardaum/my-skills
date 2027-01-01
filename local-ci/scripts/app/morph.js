// Takes the screen to the new HTML touching only what changed: an element that stays is the same one, with its scroll,
// what was opened and the chosen filter.

const keyOf = (node) => (node.nodeType === 1 ? node.id || node.getAttribute('data-key') || undefined : undefined);

const sameKind = (a, b) => a.nodeName === b.nodeName && keyOf(a) === keyOf(b);

// `open` belongs to the person: the server's only counts on a new element
function syncAttributes(from, to) {
  for (const { name, value } of to.attributes) {
    if (name !== 'open' && from.getAttribute(name) !== value) from.setAttribute(name, value);
  }
  for (const { name } of Array.from(from.attributes)) {
    if (name !== 'open' && !to.hasAttribute(name)) from.removeAttribute(name);
  }
}

// what no longer exists leaves first, so that the ones that stay don't have to move
function dropGone(from, to) {
  const wanted = new Set(Array.from(to.childNodes, keyOf));
  for (const node of Array.from(from.childNodes)) {
    const key = keyOf(node);
    if (key !== undefined && !wanted.has(key)) node.remove();
  }
}

function syncChildren(from, to) {
  dropGone(from, to);
  const keyed = new Map(Array.from(from.childNodes, (node) => [keyOf(node), node]));
  keyed.delete(undefined);
  let cursor = from.firstChild;
  for (const next of Array.from(to.childNodes)) {
    const key = keyOf(next);
    let match = key === undefined ? cursor : keyed.get(key);
    if (!match || !sameKind(match, next)) match = undefined;
    if (match === undefined) from.insertBefore(next.cloneNode(true), cursor);
    else {
      if (match !== cursor) from.insertBefore(match, cursor);
      cursor = match.nextSibling;
      morph(match, next);
    }
  }
  while (cursor) {
    const after = cursor.nextSibling;
    cursor.remove();
    cursor = after;
  }
}

export function morph(from, to) {
  if (from.nodeType !== 1) {
    if (from.nodeValue !== to.nodeValue) from.nodeValue = to.nodeValue;
    return;
  }
  syncAttributes(from, to);
  syncChildren(from, to);
}
