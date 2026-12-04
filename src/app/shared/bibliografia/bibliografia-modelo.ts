/** Reglas de un enlace de bibliografía; el backend las vuelve a comprobar. */
export const TITLE_MIN = 3;
export const TITLE_MAX = 200;
export const URL_MAX = 500;

/** Solo enlaces `http`/`https` absolutos, sin espacios ni credenciales incrustadas. */
export function isWebLink(value: string): boolean {
  if (!value || value.length > URL_MAX || /\s/.test(value) || !/^https?:\/\/[^/?#]/i.test(value)) return false;
  try {
    const url = new URL(value);
    return !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function titleError(title: string): string {
  return title.length < TITLE_MIN || title.length > TITLE_MAX
    ? `El título debe tener entre ${TITLE_MIN} y ${TITLE_MAX} caracteres`
    : '';
}

export function urlError(url: string): string {
  return isWebLink(url) ? '' : `Ingresa un enlace http:// o https:// válido de hasta ${URL_MAX} caracteres`;
}
