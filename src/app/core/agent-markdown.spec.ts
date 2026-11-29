import { parseAgentMarkdown } from './agent-markdown';

const plain = (text: string) => ({ text, bold: false, code: false });

describe('parseAgentMarkdown', () => {
  it('splits paragraphs and keeps their line breaks', () => {
    expect(parseAgentMarkdown('uno\ndos\n\ntres')).toEqual([
      { kind: 'paragraph', lines: [[plain('uno')], [plain('dos')]] },
      { kind: 'paragraph', lines: [[plain('tres')]] },
    ]);
  });

  it('reads bold and inline code, also code inside bold', () => {
    const [block] = parseAgentMarkdown('Usa **la función `sort`** y `a ** b`.');
    expect(block).toEqual({
      kind: 'paragraph',
      lines: [[
        plain('Usa '),
        { text: 'la función ', bold: true, code: false },
        { text: 'sort', bold: true, code: true },
        plain(' y '),
        { text: 'a ** b', bold: false, code: true },
        plain('.'),
      ]],
    });
  });

  it('does not read powers or a lonely marker as formatting', () => {
    for (const text of ['2**10 y 3**5', 'un ** suelto', 'una ` sola', '****']) {
      expect(parseAgentMarkdown(text)).toEqual([{ kind: 'paragraph', lines: [[plain(text)]] }]);
    }
  });

  it('reads bulleted and numbered lists, keeping the first number and continuation lines', () => {
    expect(parseAgentMarkdown('Pasos:\n- uno\n  sigue\n* dos\n\n3. tres\n4) cuatro')).toEqual([
      { kind: 'paragraph', lines: [[plain('Pasos:')]] },
      { kind: 'list', ordered: false, start: 1, items: [[plain('uno'), plain(' sigue')], [plain('dos')]] },
      { kind: 'list', ordered: true, start: 3, items: [[plain('tres')], [plain('cuatro')]] },
    ]);
  });

  it('keeps a sentence that only looks like a numbered list in its paragraph', () => {
    expect(parseAgentMarkdown('El año fue\n1999. Nada más.').map((block) => block.kind)).toEqual(['paragraph']);
  });

  it('keeps the code of a fenced block untouched, without the indentation of its fence', () => {
    expect(parseAgentMarkdown('  ```cpp\n  for (;;) {\n\n      **x**\n  }\n  ```\nfin')).toEqual([
      { kind: 'code', language: 'cpp', code: 'for (;;) {\n\n    **x**\n}' },
      { kind: 'paragraph', lines: [[plain('fin')]] },
    ]);
  });

  it('loses no text when a fence is never closed', () => {
    expect(parseAgentMarkdown('Mira:\n```py\nprint(1)\n- no es lista')).toEqual([
      { kind: 'paragraph', lines: [[plain('Mira:')]] },
      { kind: 'code', language: 'py', code: 'print(1)\n- no es lista' },
    ]);
    expect(parseAgentMarkdown('```int x = 1;')).toEqual([{ kind: 'code', language: '', code: 'int x = 1;' }]);
    expect(parseAgentMarkdown('```')).toEqual([{ kind: 'paragraph', lines: [[plain('```')]] }]);
  });

  it('treats a fence opened and closed on one line as inline code', () => {
    expect(parseAgentMarkdown('```x = 1```')).toEqual([
      { kind: 'paragraph', lines: [[{ text: 'x = 1', bold: false, code: true }]] },
    ]);
  });

  it('leaves HTML as plain text and handles CRLF and empty answers', () => {
    expect(parseAgentMarkdown('<img src=x onerror=alert(1)>\r\nok')).toEqual([
      { kind: 'paragraph', lines: [[plain('<img src=x onerror=alert(1)>')], [plain('ok')]] },
    ]);
    expect(parseAgentMarkdown('')).toEqual([]);
  });
});
