// What happens after a round: the notification, only when it turns, and the card in Orca.
import { short } from './git.mjs';
import { notify } from './notify.mjs';
import { note } from './store.mjs';
import { words } from './text.mjs';
import { callOrca, orca } from './worktree.mjs';

function notice({ name, branch }, before, after) {
  if (after.result === before.result) return undefined;
  if (after.result === 'red') return { title: words.broke(name, branch), message: `${after.failures.join(', ').slice(0, 200)} · ${short(after.tested)}` };
  return before.result === 'red' ? { title: words.fixed(name, branch), message: short(after.tested) } : undefined;
}

function card({ result, failures, tested }) {
  if (result === 'green') return [`CI ✓ ${short(tested)}`];
  const more = failures.length > 1 ? ` +${failures.length - 1}` : '';
  return [`CI ✗ ${failures[0].split('/').at(-1).slice(0, 60)}${more} · ${short(tested)}`, '--unread'];
}

/** What fails here is written down and never takes the CI with it. */
export function publish(dir, installed, before, after) {
  const attempt = (what, body) => {
    try {
      body();
    } catch (error) {
      note(dir, `${what}: ${error.message}`);
    }
  };
  attempt('notification', () => {
    const news = notice(installed, before, after);
    if (news === undefined) return;
    note(dir, `notification: ${news.title} · ${news.message}`);
    if (installed.notify) notify({ ...news, project: installed.id, round: after.runs });
  });
  attempt('Orca', () => {
    const command = installed.orca ? orca() : undefined;
    if (command) callOrca(command, ['worktree', 'set', '--worktree', `path:${installed.worktree}`, '--display-name', ...card(after)]);
  });
}
