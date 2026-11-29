/**
 * The Markdown subset of the assistant's answers: headings, paragraphs, lists, tables, quotes, separators, bold,
 * italics, web links, inline code and fenced code blocks. It produces typed data that Angular templates draw as text,
 * so nothing the model writes can become markup.
 */

export interface MarkdownSegment {
  text: string;
  bold: boolean;
  code: boolean;
  italic?: true;
  /** Only `http` and `https` addresses become links. */
  href?: string;
}

export type MarkdownBlock =
  | { kind: 'paragraph'; lines: MarkdownSegment[][] }
  | { kind: 'list'; ordered: boolean; start: number; items: MarkdownSegment[][] }
  | { kind: 'code'; language: string; code: string }
  | { kind: 'heading'; level: number; content: MarkdownSegment[] }
  | { kind: 'quote'; lines: MarkdownSegment[][] }
  | { kind: 'table'; header: MarkdownSegment[][]; rows: MarkdownSegment[][][] }
  | { kind: 'rule' };

const FENCE = /^(\s*)```([^`]*)$/;
const FENCE_END = /^\s*```\s*$/;
const BULLET = /^\s*[-*+]\s+(.*)$/;
const NUMBERED = /^\s*(\d{1,9})[.)]\s+(.*)$/;
const LANGUAGE = /^[\w+#.-]*$/;
/** A closing run of hashes needs a space before it, so "C#" keeps its own. */
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
/** A longer run of asterisks such as "****" stays as written text. */
const RULE = /^\s{0,3}(?:-{3,}|_{3,}|\*{3}|([-*_])(?: +\1){2,})\s*$/;
/** A space is required after the marker, so ">= 5" stays prose. */
const QUOTE = /^\s{0,3}>(?:\s(.*))?$/;
const TABLE_DIVIDER = /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?\s*$|^\s*\|\s*:?-{2,}:?\s*\|\s*$/;
/** A cell is made of inline code, escaped pipes and any other character that is not a pipe. */
const CELL = /(?:`[^`]*`|\\\||[^|])*/y;

/**
 * Inline code, bold, italics or a web link. Bold and italics may not touch a word on the outside, so `2**10` stays a
 * power and `n*m` a product.
 */
const INLINE =
  /(`+)((?:(?!\1)[\s\S])+)\1|(?<![\p{L}\p{N}*])\*\*(?=[^\s*])((?:`[^`]*`|(?!\*\*)[\s\S])+?)(?<=\S)\*\*(?![\p{L}\p{N}*])|(?<![\p{L}\p{N}*.])\*(?=[^\s*.])([^*\n]+?)(?<=\S)\*(?![\p{L}\p{N}*])|\[([^[\]\n]+)\]\((https?:\/\/[^\s()]+)\)/gu;

type Style = Pick<MarkdownSegment, 'bold' | 'italic' | 'href'>;

function segments(text: string, style: Style = { bold: false }): MarkdownSegment[] {
  const found: MarkdownSegment[] = [];
  let end = 0;
  const plain = (value: string) => {
    if (value) found.push({ ...style, text: value, code: false });
  };
  for (const match of text.matchAll(INLINE)) {
    plain(text.slice(end, match.index));
    if (match[2] !== undefined) found.push({ ...style, text: match[2], code: true });
    else if (match[3] !== undefined) found.push(...segments(match[3], { ...style, bold: true }));
    else if (match[4] !== undefined) found.push(...segments(match[4], { ...style, italic: true }));
    else found.push(...segments(match[5], { ...style, href: match[6] }));
    end = match.index + match[0].length;
  }
  plain(text.slice(end));
  return found;
}

function cells(line: string): string[] {
  const row = line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '');
  const found: string[] = [];
  let from = 0;
  for (;;) {
    CELL.lastIndex = from;
    const cell = CELL.exec(row)![0];
    found.push(cell.replace(/\\\|/g, '|').trim());
    from += cell.length + 1;
    if (from > row.length) return found;
  }
}

export function parseAgentMarkdown(text: string): MarkdownBlock[] {
  const lines = (text ?? '').replace(/\r\n?/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  /** The paragraph, list or quote that the next line may continue. */
  let open: Extract<MarkdownBlock, { kind: 'paragraph' | 'list' | 'quote' }> | null = null;
  const add = (block: MarkdownBlock) => {
    blocks.push(block);
    open = null;
  };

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
      add({ kind: 'code', language, code: body.join('\n') });
      continue;
    }
    if (!line.trim()) {
      open = null;
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      add({ kind: 'heading', level: heading[1].length, content: segments(heading[2]) });
      continue;
    }
    // Checked before lists: "* * *" is a separator.
    if (RULE.test(line)) {
      add({ kind: 'rule' });
      continue;
    }
    const divider = lines[index + 1];
    if (line.includes('|') && divider?.includes('|') && TABLE_DIVIDER.test(divider)) {
      const header = cells(line);
      const rows: MarkdownSegment[][][] = [];
      index++;
      while (lines[index + 1]?.includes('|')) {
        const row = cells(lines[++index]);
        rows.push(header.map((_, column) => segments(row[column] ?? '')));
      }
      add({ kind: 'table', header: header.map((cell) => segments(cell)), rows });
      continue;
    }
    const quote = QUOTE.exec(line);
    if (quote) {
      if (open?.kind !== 'quote') {
        const block: MarkdownBlock = { kind: 'quote', lines: [] };
        add(block);
        open = block;
      }
      open.lines.push(segments(quote[1] ?? ''));
      continue;
    }
    const bullet = BULLET.exec(line);
    const numbered = bullet ? null : NUMBERED.exec(line);
    // As in Markdown, only a list starting at 1 may interrupt a paragraph ("1999. ..." stays prose).
    if (bullet || (numbered && !(open?.kind === 'paragraph' && numbered[1] !== '1'))) {
      const ordered = !bullet;
      if (open?.kind !== 'list' || open.ordered !== ordered) {
        const block: MarkdownBlock = {
          kind: 'list', ordered, start: numbered ? Number(numbered[1]) : 1, items: [],
        };
        add(block);
        open = block;
      }
      open.items.push(segments(bullet ? bullet[1] : numbered![2]));
      continue;
    }
    if (open?.kind === 'list' && /^\s/.test(line)) {
      open.items[open.items.length - 1].push(...segments(` ${line.trim()}`));
      continue;
    }
    if (open?.kind !== 'paragraph') {
      const block: MarkdownBlock = { kind: 'paragraph', lines: [] };
      add(block);
      open = block;
    }
    open.lines.push(segments(line));
  }
  return blocks;
}
