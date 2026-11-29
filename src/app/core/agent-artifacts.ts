import { AgentChatMessage } from './agent-chat-store';
import { parseAgentMarkdown } from './agent-markdown';

/** Shorter snippets are read comfortably inside the message. */
export const CODE_ARTIFACT_LINES = 8;

/** Something in an answer that is worth reading on its own, beside the conversation. */
export interface Artifact {
  key: string;
  kind: 'chart' | 'problems' | 'code';
  title: string;
  subtitle: string;
  /** Only for code: its position among the code blocks of the answer, and its text. */
  codeIndex?: number;
  code?: string;
  language?: string;
}

const count = (amount: number, one: string, many: string) => `${amount} ${amount === 1 ? one : many}`;

export function artifactsOf(message: AgentChatMessage): Artifact[] {
  if (message.author !== 'agent') return [];
  const found: Artifact[] = [];
  const chart = message.response?.chart;
  if (chart?.labels.length) {
    found.push({ key: `${message.id}:chart`, kind: 'chart', title: chart.title, subtitle: 'Gráfico' });
  }
  const problems = message.response?.problems;
  if (problems?.length) {
    const plan = problems.some((problem) => problem.stage);
    found.push({
      key: `${message.id}:problems`,
      kind: 'problems',
      title: plan ? 'Plan de concurso' : 'Problemas propuestos',
      subtitle: count(problems.length, 'problema', 'problemas'),
    });
  }
  let codeIndex = -1;
  for (const block of parseAgentMarkdown(message.text)) {
    if (block.kind !== 'code') continue;
    codeIndex++;
    const lines = block.code.split('\n').length;
    if (lines < CODE_ARTIFACT_LINES) continue;
    found.push({
      key: `${message.id}:code:${codeIndex}`,
      kind: 'code',
      title: block.language ? `Código ${block.language}` : 'Código',
      subtitle: count(lines, 'línea', 'líneas'),
      codeIndex,
      code: block.code,
      language: block.language,
    });
  }
  return found;
}
