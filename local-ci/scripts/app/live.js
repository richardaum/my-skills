// The screen follows the CI: the server says that something changed, the page is asked for again and only what changed is
// replaced.
import { morph } from './morph.js';

const RETRY_MS = 2000;

export function follow({ document, location, sessionStorage, fetch, EventSource, parse, retryMs = RETRY_MS }) {
  const version = document.querySelector('meta[name="version"]')?.content;
  const offline = document.querySelector('.offline');
  let busy = false;
  let again = false;

  async function update() {
    const reply = await fetch(location.pathname);
    if (!reply.ok) return;
    morph(document.querySelector('main'), parse(await reply.text()).querySelector('main'));
  }

  // one request at a time; news that arrive in the middle ask for one more
  async function refresh() {
    again = true;
    if (busy) return;
    busy = true;
    while (again) {
      again = false;
      await update().catch(() => {});
    }
    busy = false;
  }

  function connect() {
    const events = new EventSource('/events');
    events.addEventListener('open', () => (offline.hidden = true));
    events.addEventListener('change', (event) => {
      // the server came back with new code: the whole page is replaced
      if (event.data.split(' ')[0] !== version) location.reload();
      else void refresh();
    });
    // a click on the notification uses the tab that is already open, once: going back must not bring it here again
    events.addEventListener('go', (event) => {
      const [at, path] = event.data.split(' ');
      if (Number(sessionStorage.getItem('went') ?? 0) >= Number(at)) return;
      sessionStorage.setItem('went', at);
      if (path !== location.pathname) location.assign(path);
    });
    events.addEventListener('error', () => {
      offline.hidden = false;
      // the browser comes back by itself; when it gives up, this tries again
      if (events.readyState === 2) setTimeout(connect, retryMs);
    });
    return events;
  }

  return connect();
}
