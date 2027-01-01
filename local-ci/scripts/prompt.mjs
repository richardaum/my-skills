// The "Copy prompt" button: the request, ready for an agent, to fix a round that failed.
import { short } from './git.mjs';
import { words } from './text.mjs';

const say = words.prompt;
// together, the excerpts still fit in one paste
const BUDGET = 9000;
const DETAILED = 12;

function block(run, failure, index) {
  const found = run.evidence.find((item) => item.failure === failure);
  const head = `### ${failure}${found === undefined ? '' : `\n${say.reproduce}: \`${found.reproduce}\``}`;
  if (!found?.log || index >= DETAILED) return `${head}\n${say.noPiece}`;
  const share = Math.floor(BUDGET / Math.min(run.failures.length, DETAILED));
  return `${head}\n${found.log.slice(-share)}`;
}

function suspectList({ green, commits, more }) {
  if (green === null) return say.noGreen;
  const rows = commits.map((commit) => `- ${short(commit.sha)} ${commit.subject}`);
  if (more > 0) rows.push(`- ${say.more(more, `git log ${short(green.sha)}..`)}`);
  return `${say.lastGreen}: ${short(green.sha)} "${green.subject}"${rows.length === 0 ? '' : `\n${say.suspects}\n${rows.join('\n')}`}`;
}

export const fixPrompt = (run, { name, branch }) => `${say.intro(branch, name)}

${words.commit}: ${run.sha} "${run.subject}" (${say.round} #${run.number})
${say.log}: ${run.log}

${suspectList(run.suspects)}

${say.failures}:

${run.failures.map((failure, index) => block(run, failure, index)).join('\n\n')}

${say.end}`;
