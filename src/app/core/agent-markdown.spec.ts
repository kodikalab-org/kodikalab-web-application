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

  it('reads headings without losing a trailing hash that belongs to the title', () => {
    expect(parseAgentMarkdown('## Plan\n#### Detalle ##\n# Aprende C#\n#include <set>')).toEqual([
      { kind: 'heading', level: 2, content: [plain('Plan')] },
      { kind: 'heading', level: 4, content: [plain('Detalle')] },
      { kind: 'heading', level: 1, content: [plain('Aprende C#')] },
      { kind: 'paragraph', lines: [[plain('#include <set>')]] },
    ]);
  });

  it('reads tables, keeping pipes written inside code and filling short rows', () => {
    expect(parseAgentMarkdown('| Tema | Op |\n|:---|---:|\n| Bits | `a|b` |\n| DP |\n\nfin')).toEqual([
      {
        kind: 'table',
        header: [[plain('Tema')], [plain('Op')]],
        rows: [
          [[plain('Bits')], [{ text: 'a|b', bold: false, code: true }]],
          [[plain('DP')], []],
        ],
      },
      { kind: 'paragraph', lines: [[plain('fin')]] },
    ]);
    expect(parseAgentMarkdown('usa a | b\ny ya').map((block) => block.kind)).toEqual(['paragraph']);
  });

  it('reads quotes and separators without taking comparisons or lists for them', () => {
    expect(parseAgentMarkdown('> Ojo con el borde\n> y el cero\n\n---\n\n* * *\n>= 5 casos')).toEqual([
      { kind: 'quote', lines: [[plain('Ojo con el borde')], [plain('y el cero')]] },
      { kind: 'rule' },
      { kind: 'rule' },
      { kind: 'paragraph', lines: [[plain('>= 5 casos')]] },
    ]);
  });

  it('reads italics only around words, never in products or file patterns', () => {
    expect(parseAgentMarkdown('Es *muy* útil')).toEqual([
      { kind: 'paragraph', lines: [[plain('Es '), { text: 'muy', bold: false, code: false, italic: true }, plain(' útil')]] },
    ]);
    expect(parseAgentMarkdown('Sigue *avanzando*.')[0]).toEqual({
      kind: 'paragraph',
      lines: [[plain('Sigue '), { text: 'avanzando', bold: false, code: false, italic: true }, plain('.')]],
    });
    for (const text of ['a * b * c', 'n*m y k*2', 'usa *.cpp y *.h']) {
      expect(parseAgentMarkdown(text)).toEqual([{ kind: 'paragraph', lines: [[plain(text)]] }]);
    }
  });

  it('links only web addresses and leaves any other destination as written text', () => {
    expect(parseAgentMarkdown('Mira [el problema](https://codeforces.com/p/1).')).toEqual([
      {
        kind: 'paragraph',
        lines: [[plain('Mira '), { text: 'el problema', bold: false, code: false, href: 'https://codeforces.com/p/1' }, plain('.')]],
      },
    ]);
    for (const text of ['[x](javascript:alert(1))', '[y](data:text/html,a)', 'dp[i](j)']) {
      expect(parseAgentMarkdown(text)).toEqual([{ kind: 'paragraph', lines: [[plain(text)]] }]);
    }
  });
});
