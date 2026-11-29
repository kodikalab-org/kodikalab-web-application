/**
 * The Markdown subset of the assistant's answers: paragraphs, lists, bold, inline code and fenced code blocks.
 * It produces typed data that Angular templates draw as text, so nothing the model writes can become markup.
 */

export interface MarkdownSegment {
  text: string;
  bold: boolean;
  code: boolean;
}

export type MarkdownBlock =
  | { kind: 'paragraph'; lines: MarkdownSegment[][] }
  | { kind: 'list'; ordered: boolean; start: number; items: MarkdownSegment[][] }
  | { kind: 'code'; language: string; code: string };

const FENCE = /^(\s*)```([^`]*)$/;
const FENCE_END = /^\s*```\s*$/;
const BULLET = /^\s*[-*+]\s+(.*)$/;
const NUMBERED = /^\s*(\d{1,9})[.)]\s+(.*)$/;
const LANGUAGE = /^[\w+#.-]*$/;

/** Inline code, or bold that does not touch a word on the outside (so `2**10` stays a power). */
const INLINE = /(`+)((?:(?!\1)[\s\S])+)\1|(?<![\p{L}\p{N}*])\*\*(?=[^\s*])((?:`[^`]*`|(?!\*\*)[\s\S])+?)(?<=\S)\*\*(?![\p{L}\p{N}*])/gu;

function segments(text: string, bold = false): MarkdownSegment[] {
  const found: MarkdownSegment[] = [];
  let end = 0;
  const plain = (value: string) => {
    if (value) found.push({ text: value, bold, code: false });
  };
  for (const match of text.matchAll(INLINE)) {
    plain(text.slice(end, match.index));
    if (match[2] !== undefined) found.push({ text: match[2], bold, code: true });
    else found.push(...segments(match[3], true));
    end = match.index + match[0].length;
  }
  plain(text.slice(end));
  return found;
}

export function parseAgentMarkdown(text: string): MarkdownBlock[] {
  const lines = (text ?? '').replace(/\r\n?/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  /** The paragraph or list that the next line may continue. */
  let open: Exclude<MarkdownBlock, { kind: 'code' }> | null = null;

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const fence = FENCE.exec(line);
    // A lone fence on the last line has nothing to wrap, so it stays visible as text.
    if (fence && (fence[2].trim() || index < lines.length - 1)) {
      const indent = fence[1].length;
      const info = fence[2].trim();
      const language = LANGUAGE.test(info) ? info : '';
      const body = info && !language ? [info] : [];
      while (++index < lines.length && !FENCE_END.test(lines[index])) {
        const leading = lines[index].length - lines[index].trimStart().length;
        body.push(lines[index].slice(Math.min(indent, leading)));
      }
      blocks.push({ kind: 'code', language, code: body.join('\n') });
      open = null;
      continue;
    }
    if (!line.trim()) {
      open = null;
      continue;
    }
    const bullet = BULLET.exec(line);
    const numbered = bullet ? null : NUMBERED.exec(line);
    // As in Markdown, only a list starting at 1 may interrupt a paragraph ("1999. ..." stays prose).
    if (bullet || (numbered && !(open?.kind === 'paragraph' && numbered[1] !== '1'))) {
      const ordered = !bullet;
      if (open?.kind !== 'list' || open.ordered !== ordered) {
        open = { kind: 'list', ordered, start: numbered ? Number(numbered[1]) : 1, items: [] };
        blocks.push(open);
      }
      open.items.push(segments(bullet ? bullet[1] : numbered![2]));
      continue;
    }
    if (open?.kind === 'list' && /^\s/.test(line)) {
      open.items[open.items.length - 1].push(...segments(` ${line.trim()}`));
      continue;
    }
    if (open?.kind !== 'paragraph') {
      open = { kind: 'paragraph', lines: [] };
      blocks.push(open);
    }
    open.lines.push(segments(line));
  }
  return blocks;
}
