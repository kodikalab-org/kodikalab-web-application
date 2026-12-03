/** The server writes some values as constants inside its sentences; these are their words. */
const WORDS: Record<string, string> = {
  ACTIVO: 'activo', ARCHIVADO: 'archivado', BORRADOR: 'borrador', CONFIRMADO: 'confirmado', INACTIVO: 'inactivo',
  PENDIENTE: 'pendiente', PROTEGIDO: 'protegido', PUBLICADO: 'publicado', PUBLICO: 'público', RECHAZADO: 'rechazado',
};

const replaceAfter = (text: string, pattern: RegExp) =>
  text.replace(pattern, (found, lead: string, value: string) => (WORDS[value] ? lead + WORDS[value] : found));

/** Only the places the server fills with a constant are touched, never names or descriptions in general. */
export function readableSummary(summary: string): string {
  return replaceAfter(summary, /(Visibilidad: |solicitud |Registrar resultado )([A-Z]+)\b/g);
}

export function readableResult(message: string): string {
  return replaceAfter(message, /(Estado(?: de membresía)?: )([A-Z]+)(?=\.)/g);
}
