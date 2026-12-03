import { ScoreboardCell, ScoreboardRow } from '../../core/competitions-api';

/** Text printed inside one cell: `attempts/minute` when accepted, `attempts/-` when failed, `attempts/?` when hidden or pending. */
export function cellText(cell: Pick<ScoreboardCell, 'result' | 'attempts' | 'minutes'>): string {
  switch (cell.result) {
    case 'RESUELTO':
      return `${cell.attempts}/${cell.minutes ?? '-'}`;
    case 'EN_PROGRESO':
      return `${cell.attempts}/-`;
    case 'PENDIENTE':
    case 'FROZEN':
      return `${cell.attempts}/?`;
    default:
      return '';
  }
}

const attemptsText = (attempts: number) => `${attempts} ${attempts === 1 ? 'intento' : 'intentos'}`;

/** Accessible description of a cell, for example `B: aceptado en el intento 2, minuto 39, primero en resolverlo`. */
export function cellLabel(letter: string, cell: ScoreboardCell): string {
  switch (cell.result) {
    case 'RESUELTO': {
      const when = cell.minutes === null ? '' : `, minuto ${cell.minutes}`;
      return `${letter}: aceptado en el intento ${cell.attempts}${when}${cell.firstSolve ? ', primero en resolverlo' : ''}`;
    }
    case 'EN_PROGRESO':
      return `${letter}: ${attemptsText(cell.attempts)} sin aceptar`;
    case 'PENDIENTE':
      return `${letter}: ${attemptsText(cell.attempts)}, pendiente de verificación`;
    case 'FROZEN':
      return `${letter}: ${attemptsText(cell.attempts)}, resultado oculto por el congelamiento del marcador`;
    default:
      return `${letter}: sin intentos`;
  }
}

/** CSS class of a cell by state. */
export function cellClass(cell: Pick<ScoreboardCell, 'result'>): string {
  switch (cell.result) {
    case 'RESUELTO':
      return 'sb-ok';
    case 'EN_PROGRESO':
      return 'sb-fail';
    case 'PENDIENTE':
    case 'FROZEN':
      return 'sb-wait';
    default:
      return 'sb-none';
  }
}

const fold = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/** Rows whose participant name contains `query` (accents and case ignored). */
export function filterRows(rows: readonly ScoreboardRow[], query: string): ScoreboardRow[] {
  const needle = fold(query);
  return needle ? rows.filter((row) => fold(row.fullName).includes(needle)) : [...rows];
}

/** True when the row shares its position with the row above, so the number is printed once and `=` follows. */
export function isTiedWithPrevious(rows: readonly ScoreboardRow[], index: number): boolean {
  return index > 0 && rows[index - 1].position === rows[index].position;
}
