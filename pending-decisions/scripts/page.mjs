// The local page sends the answers to the chats that asked, in one request. One tab per list: the newest takes over, and it reloads
// itself when the list changes. What was marked or typed is kept in the browser.
import { createHash } from 'node:crypto';
import { isSession } from './list.mjs';

/** Changes when what the page shows or does changes, so an open tab also picks up new code. */
export const version = ({ items, language }) => createHash('sha256').update(JSON.stringify([items, language, SCRIPT, STYLE])).digest('hex').slice(0, 16);

const TEXT = {
  en: {
    title: 'Waiting on you',
    empty: 'Nothing is waiting on you.',
    by: 'By',
    where: 'Where',
    otherwise: 'Without an answer',
    done: 'Done',
    other: 'Another answer',
    updated: 'Updated',
    copy: 'Send answers',
    pick: 'Answer at least one item to send.',
    uncertain: "Couldn't confirm the delivery. Answer in the chat.",
    inChat: 'Answer this one in the chat.',
  },
  pt: {
    title: 'Esperando você',
    empty: 'Nada está esperando você.',
    by: 'Até',
    where: 'Onde',
    otherwise: 'Sem resposta',
    done: 'Feito',
    other: 'Outra resposta',
    updated: 'Atualizada em',
    copy: 'Enviar respostas',
    pick: 'Responda pelo menos um item para enviar.',
    uncertain: 'Não deu para confirmar o envio. Responda no chat.',
    inChat: 'Responda esta no chat.',
  },
};

/** For an item whose chat isn't known: the page has nowhere to send its answer. */
export const answerInChat = (language) => TEXT[language].inChat;

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escape = (text) => String(text).replace(/[&<>"']/g, (char) => ESCAPES[char]);
const place = (text) =>
  /^https?:\/\/\S+$/.test(text) ? `<a href="${escape(text)}" target="_blank" rel="noreferrer">${escape(text)}</a>` : escape(text);

function choice(number, { key, text }) {
  const label = key ? `<b>${key}</b> ` : '';
  return `<label class="choice"><input type="radio" name="n${number}" value="${escape(key ?? text)}"><span>${label}${escape(text)}</span></label>`;
}

function row(item, words) {
  const { number, title, options, by, where, otherwise } = item;
  const facts = [
    where && `<p>${words.where}: ${place(where)}</p>`,
    otherwise && `<p>${words.otherwise}: ${escape(otherwise)}</p>`,
  ];
  const deadline = by ? `<p class="deadline">${words.by} ${escape(by)}</p>` : '';
  const details = `${deadline}
<div class="facts">${facts.filter(Boolean).join('')}</div>`;
  const start = `<li id="n${number}" class="item">
<span class="number" aria-hidden="true">${number}</span>`;
  const question = `<span class="hidden">${number}. </span>${escape(title)}`;
  if (!isSession(item.session)) {
    const texts = options.map(({ key, text }) => `<li><b>${key}</b> ${escape(text)}</li>`).join('');
    return `${start}
<div><h2>${question}</h2>
${details}
${texts && `<ul>${texts}</ul>`}<p class="in-chat">${words.inChat}</p></div></li>`;
  }
  const choices = options.length ? options : [{ text: words.done }];
  return `${start}
<fieldset data-number="${number}">
<legend>${question}</legend>
${details}
<div class="choices">${choices.map((one) => choice(number, one)).join('')}</div>
<label class="other">${words.other}<textarea rows="1"></textarea></label>
</fieldset></li>`;
}

const STYLE = `
*,*::before,*::after{box-sizing:border-box;min-width:0}
:root{color-scheme:light dark;scrollbar-gutter:stable;text-wrap:pretty;overflow-wrap:break-word;
--ground:light-dark(oklch(96% .012 200),oklch(24% .02 215));
--sheet:light-dark(oklch(100% 0 none),oklch(29% .022 215));
--ink:light-dark(oklch(27% .04 225),oklch(94% .01 200));
--soft:light-dark(oklch(47% .03 225),oklch(76% .02 205));
--ticket:light-dark(oklch(45% .1 200),oklch(80% .1 190));
--on-ticket:light-dark(oklch(100% 0 none),oklch(24% .02 215));
--due:light-dark(oklch(48% .14 45),oklch(82% .12 70));
--line:color-mix(in oklch,var(--ink) 45%,transparent);
--sign:Bahnschrift,"DIN Alternate","Roboto Condensed","Segoe UI",sans-serif}
body{margin:0;min-height:100svh;background:var(--ground);color:var(--ink);font:1rem/1.5 "Segoe UI",system-ui,sans-serif}
main{max-inline-size:46rem;margin-inline:auto;padding-inline:clamp(1rem,.5rem + 2.5vw,2rem);padding-block:clamp(1.5rem,1rem + 2.5vw,3rem) 2rem}
h1{margin:0;font:600 clamp(1.75rem,1.5rem + 1.2vw,2.5rem)/1.1 var(--sign);text-wrap:balance}
header p,.facts{color:var(--soft)}
header p{margin-block:.35rem 0}
ol{list-style:none;margin:0;margin-block-start:1.75rem;padding:0;display:grid;gap:1rem}
.item{display:grid;grid-template-columns:clamp(3rem,2rem + 5vw,5rem) 1fr;gap:clamp(.5rem,2vw,1.25rem);background:var(--sheet);border-radius:.5rem;padding:clamp(1rem,.75rem + 1.25vw,1.5rem);scroll-margin-block-start:1rem}
.item:target{outline:3px solid var(--ticket)}
.number{font:600 clamp(2.25rem,1.6rem + 3vw,3.75rem)/.9 var(--sign);color:var(--ticket);font-variant-numeric:tabular-nums}
fieldset{border:0;margin:0;padding:0}
legend,h2{margin:0;padding:0;font-size:1.125rem;font-weight:600;line-height:1.35}
ul{list-style:none;margin:0;margin-block-start:1rem;padding:0;display:grid;gap:.5rem}
.in-chat{margin:0;margin-block-start:1rem;font-weight:600}
.deadline{margin-block:.35rem 0;color:var(--due);font-weight:600}
.choices{display:grid;gap:.5rem;margin-block-start:1rem}
.choice{display:flex;gap:.65rem;align-items:start;padding:.65rem .8rem;border:1px solid var(--line);border-radius:.4rem;cursor:pointer}
.choice input{flex:none;inline-size:1.1rem;block-size:1.1rem;margin:0;margin-block-start:.2rem;accent-color:var(--ticket)}
.choice:has(:checked){border-color:var(--ticket);background:color-mix(in oklch,var(--ticket) 12%,transparent)}
.choice:active{background:color-mix(in oklch,var(--ticket) 20%,transparent)}
.other{display:grid;gap:.25rem;margin-block-start:.75rem;color:var(--soft)}
textarea{field-sizing:content;min-block-size:2.75rem;max-block-size:12lh;resize:none;padding:.55rem .8rem;border:1px solid var(--line);border-radius:.4rem;background:transparent;color:var(--ink);font:inherit}
.facts p{margin-block:.35rem 0}
a{color:var(--ticket)}
footer{position:sticky;inset-block-end:0;display:flex;flex-wrap:wrap;gap:.5rem 1rem;align-items:center;margin-block-start:1rem;padding-block:1rem;background:var(--ground)}
footer p{margin:0;flex:1 1 14rem}
pre{flex:1 1 100%;margin:0;white-space:pre-wrap;font:inherit}
button{font:inherit;font-weight:600;line-height:1.2;padding:.8rem 1.25rem;border:0;border-radius:.4rem;background:var(--ticket);color:var(--on-ticket);cursor:pointer;touch-action:manipulation;user-select:none}
button:active{transform:scale(.97)}
:focus-visible{outline:max(2px,.08em) solid var(--ticket);outline-offset:.2em}
.hidden{position:absolute;inline-size:1px;block-size:1px;overflow:clip;clip-path:inset(50%)}
[hidden]{display:none}
@media (hover:hover) and (pointer:fine){button:hover{background:color-mix(in oklch,var(--ticket),var(--ink) 18%)}.choice:hover{border-color:var(--ticket)}}
@media (prefers-reduced-motion:no-preference){button{transition:transform 160ms ease-out}}
`;

/** Runs in the page. */
const SCRIPT = `
const words = JSON.parse(document.querySelector('#words').textContent);
const status = document.querySelector('[role=status]');
const answers = () => [...document.querySelectorAll('fieldset')].flatMap((set) => {
  const said = [set.querySelector(':checked')?.value, set.querySelector('textarea').value.trim()].filter(Boolean);
  return said.length ? [{ number: Number(set.dataset.number), answer: said.join('. ') }] : [];
});
const sets = [...document.querySelectorAll('fieldset')];
const title = (set) => set.querySelector('legend').textContent;
const read = () => { try { return JSON.parse(localStorage.getItem(location.pathname)) ?? {}; } catch { return {}; } };
const write = (drafts) => localStorage.setItem(location.pathname, JSON.stringify(drafts));
for (const set of sets) {
  const draft = read()[set.dataset.number];
  if (draft?.title !== title(set)) continue;
  for (const input of set.querySelectorAll('input')) input.checked = input.value === draft.choice;
  set.querySelector('textarea').value = draft.text;
}
const keep = (event) => {
  const set = event.target.closest('fieldset');
  if (set) write({ ...read(), [set.dataset.number]: { title: title(set), choice: set.querySelector(':checked')?.value, text: set.querySelector('textarea').value } });
};
document.addEventListener('input', keep);
document.addEventListener('change', keep);

// an older tab of this list closes itself; its answers in progress are already stored
const tabs = new BroadcastChannel(location.pathname);
tabs.onmessage = () => window.close();
tabs.postMessage('opened');

let sending = false;
let stale = false;
const refresh = () => {
  if (stale && !sending && document.activeElement?.tagName !== 'TEXTAREA') location.reload();
};
document.addEventListener('focusout', () => setTimeout(refresh));
new EventSource(location.pathname + '/events').onmessage = ({ data }) => {
  stale = data !== words.version;
  refresh();
};

document.querySelector('button')?.addEventListener('click', async () => {
  const selected = answers();
  if (!selected.length) return void (status.textContent = words.pick);
  const button = document.querySelector('button');
  button.disabled = true;
  sending = true;
  try {
    const response = await fetch(location.pathname + '/answer', {method:'POST', headers:{'Content-Type':'application/json', 'X-Decision-Token':location.pathname.slice(1)}, body:JSON.stringify({ answers: selected })});
    const { results } = await response.json();
    const drafts = read();
    for (const { number, ok } of results) if (ok) delete drafts[number];
    write(drafts);
    // items with the same outcome share one sentence
    const messages = [...new Set(results.map(({ message }) => message))];
    status.textContent = messages.map((message) => results.filter((one) => one.message === message).map(({ number }) => number).join(', ') + ': ' + message).join(' ');
    // nothing left to do here; on failure the tab stays, with the reason
    if (results.every(({ ok }) => ok)) window.close();
  } catch {
    status.textContent = words.uncertain;
  } finally {
    button.disabled = false;
    sending = false;
    refresh();
  }
});
`;

export function page({ items, language }, project, now = new Date()) {
  const words = TEXT[language];
  const when = now.toLocaleString(language === 'pt' ? 'pt-BR' : 'en-US', { dateStyle: 'short', timeStyle: 'short' });
  const list = items.length
    ? `<ol>${items.map((item) => row(item, words)).join('\n')}</ol>
${items.some(({ session }) => isSession(session)) ? `<footer><button type="button">${words.copy}</button><p role="status"></p></footer>` : ''}`
    : `<p>${words.empty}</p>`;
  const data = JSON.stringify({ pick: words.pick, uncertain: words.uncertain, version: version({ items, language }) });
  return `<!doctype html>
<html lang="${language === 'pt' ? 'pt-BR' : 'en'}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark"><title>${words.title}, ${escape(project)}</title><style>${STYLE}</style></head>
<body><main><header><h1>${words.title}</h1><p>${escape(project)}. ${words.updated} ${escape(when)}</p></header>
${list}</main>
<script type="application/json" id="words">${data}</script><script>${SCRIPT}</script></body></html>
`;
}
