import { pickVoice, speakableText } from './agent-speech';

const voice = (lang: string) => ({ lang, name: lang }) as SpeechSynthesisVoice;

describe('Agent speech helpers', () => {
  it('strips Markdown, code blocks and addresses before reading', () => {
    const text = speakableText([
      '## Plan', 'Mira **esto** y _aquello_: [el enlace](https://codeforces.com/x) o https://example.com/y.',
      '```js', 'const secret = 1;', '```', '- usa `dp[i]` aquí', '1. segundo paso',
    ].join('\n'));
    expect(text).toBe('Plan Mira esto y aquello: el enlace o usa dp[i] aquí segundo paso');
    expect(text).not.toMatch(/secret|http|[*`#]/);
  });

  it('skips the lines that start with "Fuente:"', () => {
    expect(speakableText('Puedes crear un grupo.\n\nFuente: Preguntas frecuentes')).toBe('Puedes crear un grupo.');
    expect(speakableText('Sí.\n**Fuente:** [FAQ](https://x.test)\n_Fuente: manual_\nListo.')).toBe('Sí. Listo.');
    expect(speakableText('La fuente: el club.')).toBe('La fuente: el club.');
  });

  it('reads quoted text without the angle quotes', () => {
    expect(speakableText('Pulsa «Crear grupo» y listo.')).toBe('Pulsa Crear grupo y listo.');
  });

  it('prefers es-419, then es-PE, then es-ES, then any Spanish voice', () => {
    const all = [voice('en-US'), voice('es-ES'), voice('es-PE'), voice('es-419')];
    expect(pickVoice(all)?.lang).toBe('es-419');
    expect(pickVoice(all.filter((v) => v.lang !== 'es-419'))?.lang).toBe('es-PE');
    expect(pickVoice([voice('en-US'), voice('es-ES')])?.lang).toBe('es-ES');
    expect(pickVoice([voice('en-US'), voice('es-MX')])?.lang).toBe('es-MX');
    expect(pickVoice([voice('en-US')])).toBeNull();
  });
});
