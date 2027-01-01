// Every text a person reads, in Portuguese or English, as the system is.
const PORTUGUESE = {
  locale: 'pt-BR',
  app: 'CI local',
  states: { passed: 'Passou', failed: 'Falhou', running: 'Rodando', queued: 'Na fila', skipped: 'Pulado', none: 'Sem rodadas' },
  broke: (project, branch) => `${project}: a ${branch} quebrou`,
  fixed: (project, branch) => `${project}: a ${branch} voltou a passar`,
  ago: (time) => `há ${time}`,
  now: 'agora',
  days: (n) => `${n} ${n === 1 ? 'dia' : 'dias'}`,
  today: 'hoje',
  yesterday: 'ontem',
  projects: 'Projetos',
  noProjects: 'Nenhum projeto com o CI instalado',
  noRounds: 'Nenhuma rodada ainda',
  whenItRuns: (branch) => `O CI roda a cada commit ou merge na ${branch}.`,
  allRounds: 'Todas as rodadas',
  allStates: 'Todos os estados',
  state: 'Estado',
  check: 'Verificação',
  rounds: (n) => (n === 1 ? '1 rodada' : `${n} rodadas`),
  inAWeek: 'em 7 dias',
  usually: (time) => `normalmente ${time}`,
  failing: (branch) => `A ${branch} está falhando`,
  since: (time, commit) => ` desde ${time}, no commit ${commit}`,
  flaky: 'Testes instáveis',
  times: (n, fix) => `${n} ${n === 1 ? 'vez' : 'vezes'}${fix ? ', corrigir' : ''}`,
  noRunner: 'sem executor',
  waiting: (project) => `esperando ${project}`,
  jobs: 'Jobs',
  failed: 'Falhou',
  unstable: 'Instável',
  unstableWhy: 'falhou e passou ao repetir',
  annotations: 'Anotações',
  log: 'Registro',
  wholeLog: 'arquivo inteiro',
  started: 'Disparada',
  took: 'Duração',
  commit: 'Commit',
  onBranch: (branch) => `em ${branch}`,
  skippedWhy: 'Nada mudou nos caminhos deste job desde a última vez em que ele passou.',
  copyPrompt: 'Copiar prompt',
  copied: 'Copiado',
  notCopied: 'Não foi possível copiar',
  offline: 'Sem conexão com o CI local. Tentando de novo.',
  notFound: 'Não existe',
  again: (what) => `Repetir: ${what}`,
  ciError: 'Erro do CI',
  prompt: {
    intro: (branch, project) => `A ${branch} do projeto ${project} está falhando no CI local. Encontre a causa e corrija.`,
    round: 'rodada',
    log: 'Registro completo',
    noGreen: 'Nenhum commit anterior passou no CI: não há de onde partir para os suspeitos.',
    lastGreen: 'Último commit que passou',
    suspects: 'Suspeitos, os commits depois dele até o testado:',
    more: (n, command) => `e mais ${n} que não cabem aqui (\`${command}\`)`,
    failures: 'Falhas',
    reproduce: 'Reproduzir',
    noPiece: '(sem trecho aqui: veja o registro completo)',
    end: 'Leia as regras do projeto (AGENTS.md ou CLAUDE.md) antes. Corrija a causa; se ela for de comportamento, com um teste que falhe antes. Entregue com os comandos acima passando.',
  },
  line: {
    none: 'CI: sem rodada ainda',
    running: (sha, time) => `CI rodando ${sha} há ${time}`,
    queued: (sha, project) => `CI na fila ${sha}${project ? `, esperando ${project}` : ''}`,
    before: (text) => ` · antes: ${text}`,
    untested: (sha) => ` · ${sha} sem teste: \`git local-ci run\``,
    fix: (files) => ` · corrigir instável: ${files}`,
  },
  detail: {
    green: 'último verde', took: 'duração', jobs: 'jobs', flaky: 'instável', log: 'registro', page: 'página', worktree: 'worktree do CI, não apague',
    range: (n, sha) => `intervalo: ${n} commit(s) desde ${sha}, testados só na ponta`,
    pageOff: 'página: fora do ar, `git local-ci open` a abre',
    hooksBack: 'ganchos: outra ferramenta os tinha apagado; foram postos de volta',
  },
};

const ENGLISH = {
  locale: 'en-US',
  app: 'Local CI',
  states: { passed: 'Passed', failed: 'Failed', running: 'Running', queued: 'Queued', skipped: 'Skipped', none: 'No rounds' },
  broke: (project, branch) => `${project}: ${branch} is failing`,
  fixed: (project, branch) => `${project}: ${branch} is passing again`,
  ago: (time) => `${time} ago`,
  now: 'now',
  days: (n) => `${n} ${n === 1 ? 'day' : 'days'}`,
  today: 'today',
  yesterday: 'yesterday',
  projects: 'Projects',
  noProjects: 'No project has the CI installed',
  noRounds: 'No rounds yet',
  whenItRuns: (branch) => `The CI runs on every commit or merge on ${branch}.`,
  allRounds: 'All rounds',
  allStates: 'All states',
  state: 'State',
  check: 'Check',
  rounds: (n) => (n === 1 ? '1 round' : `${n} rounds`),
  inAWeek: 'in 7 days',
  usually: (time) => `usually ${time}`,
  failing: (branch) => `${branch} is failing`,
  since: (time, commit) => ` since ${time}, at commit ${commit}`,
  flaky: 'Flaky tests',
  times: (n, fix) => `${n} ${n === 1 ? 'time' : 'times'}${fix ? ', fix it' : ''}`,
  noRunner: 'nothing running it',
  waiting: (project) => `waiting for ${project}`,
  jobs: 'Jobs',
  failed: 'Failed',
  unstable: 'Flaky',
  unstableWhy: 'failed, then passed when repeated',
  annotations: 'Annotations',
  log: 'Log',
  wholeLog: 'whole file',
  started: 'Started',
  took: 'Duration',
  commit: 'Commit',
  onBranch: (branch) => `on ${branch}`,
  skippedWhy: 'Nothing changed in the paths of this job since the last time it passed.',
  copyPrompt: 'Copy prompt',
  copied: 'Copied',
  notCopied: "Couldn't copy",
  offline: 'No connection to the local CI. Trying again.',
  notFound: 'Not found',
  again: (what) => `Repeat: ${what}`,
  ciError: 'CI error',
  prompt: {
    intro: (branch, project) => `${branch} of the project ${project} is failing in the local CI. Find the cause and fix it.`,
    round: 'round',
    log: 'Full log',
    noGreen: 'No earlier commit passed in the CI, so there is no starting point for suspects.',
    lastGreen: 'Last commit that passed',
    suspects: 'Suspects, the commits after it up to the tested one:',
    more: (n, command) => `and ${n} more that don't fit here (\`${command}\`)`,
    failures: 'Failures',
    reproduce: 'Reproduce',
    noPiece: '(no excerpt here: see the full log)',
    end: "Read the project's rules (AGENTS.md or CLAUDE.md) first. Fix the cause; when it is about behavior, with a test that fails before. Deliver with the commands above passing.",
  },
  line: {
    none: 'CI: no round yet',
    running: (sha, time) => `CI running ${sha} for ${time}`,
    queued: (sha, project) => `CI queued ${sha}${project ? `, waiting for ${project}` : ''}`,
    before: (text) => ` · before: ${text}`,
    untested: (sha) => ` · ${sha} not tested: \`git local-ci run\``,
    fix: (files) => ` · fix flaky: ${files}`,
  },
  detail: {
    green: 'last green', took: 'duration', jobs: 'jobs', flaky: 'flaky', log: 'log', page: 'page', worktree: "the CI's worktree, don't delete it",
    range: (n, sha) => `range: ${n} commit(s) since ${sha}, only the newest was tested`,
    pageOff: 'page: not running, `git local-ci open` opens it',
    hooksBack: 'hooks: another tool had erased them; they are back',
  },
};

const system = process.env.LOCAL_CI_LANG || Intl.DateTimeFormat().resolvedOptions().locale;
export const language = system.toLowerCase().startsWith('pt') ? 'pt' : 'en';
export const words = language === 'pt' ? PORTUGUESE : ENGLISH;

export function duration(ms) {
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

/** "3 min", "2 h", "4 days". */
export function span(ms) {
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} h` : words.days(Math.round(hours / 24));
}

export const ago = (ms) => (ms < 60_000 ? words.now : words.ago(span(ms)));

const DAY = 24 * 60 * 60 * 1000;
const dayOf = (at) => new Date(at).toDateString();

export function when(at, now) {
  const time = new Date(at).toLocaleTimeString(words.locale, { hour: '2-digit', minute: '2-digit' });
  if (dayOf(at) === dayOf(now)) return `${words.today}, ${time}`;
  if (dayOf(at) === dayOf(now - DAY)) return `${words.yesterday}, ${time}`;
  return `${new Date(at).toLocaleDateString(words.locale, { day: '2-digit', month: '2-digit' })}, ${time}`;
}
