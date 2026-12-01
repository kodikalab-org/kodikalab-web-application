const KNOWN: Record<string, string> = {
  DISTINCT_ACCEPTED_PROBLEMS_DESC: 'Ordenado por problemas aceptados distintos, de mayor a menor',
  SHARED_POSITION_1_1_3: 'Empates comparten posición (1, 1, 3)',
};

/**
 * The service sends criteria as internal codes. Known codes become a Spanish sentence, other codes
 * are made readable, and text that is already a sentence is shown as it comes.
 */
export function criterionText(value: string | null | undefined): string {
  const raw = (value ?? '').trim();
  if (!raw) return '';
  if (KNOWN[raw]) return KNOWN[raw];
  if (!/^[A-Z0-9_]+$/.test(raw)) return raw;
  const words = raw.toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
