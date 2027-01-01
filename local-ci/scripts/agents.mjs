// The section of AGENTS.md (or CLAUDE.md) that tells every agent how to live with the CI.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { FILE } from './config.mjs';
import { readText, write } from './store.mjs';

const START = '<!-- local-ci:start -->';
const END = '<!-- local-ci:end -->';

const ENGLISH = (branch, jobs) => `## Local CI

Every commit or merge on \`${branch}\` is tested in the background, in a worktree of its own: ${jobs} (\`${FILE}\`).

- **Before delivering:** run only what is quick and covers the change, such as lint, types and the tests of the files you touched. The full run belongs to the CI: don't run it by hand and don't wait for it.
- \`git local-ci status\` says what the CI found. Read it when you start and after the work lands on \`${branch}\`. If it is red, fix that first or tell the user. A test it calls flaky twice needs a fix.
- Never delete the CI's worktree, not even when cleaning up; \`git local-ci status\` shows where it is.
- If git doesn't know \`local-ci\`, this clone doesn't have the CI yet: install it with the \`local-ci\` skill.`;

const PORTUGUESE = (branch, jobs) => `## CI local

Cada commit ou merge na \`${branch}\` é testado em segundo plano, numa worktree própria: ${jobs} (\`${FILE}\`).

- **Antes de entregar:** rode só o que é rápido e cobre a mudança, como lint, tipos e os testes dos arquivos mexidos. A rodada completa é do CI: não a rode à mão nem espere por ela.
- \`git local-ci status\` diz o que o CI achou. Leia ao começar e depois que o trabalho chegar à \`${branch}\`. Se estiver vermelho, corrija antes ou avise o usuário. Teste que ele chamar de instável duas vezes pede correção.
- Nunca apague a worktree do CI, nem na limpeza de fim de trabalho; \`git local-ci status\` mostra onde ela fica.
- Se o git não conhecer \`local-ci\`, este clone ainda não tem o CI: instale com a skill \`local-ci\`.`;

const inPortuguese = (text) => (text.match(/\b(não|você|é|são|antes|arquivos?|para)\b/gi)?.length ?? 0) > 3;

/** Writes the section once, or updates it in place. Returns the name of the file when it changed. */
export function writeSection(root, { branch, jobs }) {
  const name = ['AGENTS.md', 'CLAUDE.md'].find((one) => existsSync(join(root, one))) ?? 'AGENTS.md';
  const path = join(root, name);
  const text = readText(path) ?? '';
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const body = (inPortuguese(text) ? PORTUGUESE : ENGLISH)(branch, jobs.map((job) => job.name).join(', '));
  const section = `${START}\n${body}\n${END}`.replaceAll('\n', eol);
  const from = text.indexOf(START);
  const to = text.indexOf(END);
  const next =
    from !== -1 && to > from
      ? text.slice(0, from) + section + text.slice(to + END.length)
      : `${text}${text === '' || text.endsWith('\n') ? '' : eol}${text === '' ? '' : eol}${section}${eol}`;
  if (next === text) return undefined;
  write(path, next);
  return name;
}
