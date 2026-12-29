// What the notification says, as Windows toast XML. "reminder" keeps it on screen until the person acts.
import { escape } from './page.mjs';

const TEXT = {
  en: { one: '1 decision waiting on you', many: 'decisions waiting on you', by: 'by', more: 'more', see: 'See the list', later: 'Remind me later', again: 'Remind me in', times: ['15 minutes', '1 hour', '4 hours'] },
  pt: { one: '1 decisão esperando você', many: 'decisões esperando você', by: 'até', more: 'a mais', see: 'Ver a lista', later: 'Lembrar depois', again: 'Lembrar de novo em', times: ['15 minutos', '1 hora', '4 horas'] },
};

export function toast({ items, language }, project, link) {
  const words = TEXT[language];
  const title = items.length === 1 ? words.one : `${items.length} ${words.many}`;
  const lines = items.slice(0, 2).map(({ number, title: text, by }) => `${number}. ${text}${by ? ` (${words.by} ${by})` : ''}`);
  if (items.length > 2) lines[1] += ` +${items.length - 2} ${words.more}`;
  const url = escape(link);
  const texts = [title, ...lines].map((line) => `<text>${escape(line)}</text>`).join('');
  const times = [15, 60, 240].map((m, i) => `<selection id="${m}" content="${words.times[i]}"/>`).join('');
  return `<toast scenario="reminder" activationType="protocol" launch="${url}"><visual><binding template="ToastGeneric">${texts}<text placement="attribution">${escape(project)}</text></binding></visual><actions><input id="again" type="selection" title="${words.again}" defaultInput="60">${times}</input><action activationType="protocol" arguments="${url}" content="${words.see}"/><action activationType="system" arguments="snooze" hint-inputId="again" content="${words.later}"/></actions></toast>`;
}
