export interface NavLink {
  label: string;
  path: string;
  fragment?: string;
  /** Header highlight: `true` only on the exact URL (Inicio); otherwise sub-routes such as `/concursos/3/5` keep it active. */
  exact?: boolean;
}

/** Links shown in the header bar (the first five entries of the full navigation). */
export const HEADER_LINK_COUNT = 5;

/**
 * The main navigation: the five header links followed by the two profile pages. The profile pages live in the user
 * dropdown; progress, ranking, performance and official results are reached from each group's hub and the home cards.
 */
export function navigationFor(coach: boolean): NavLink[] {
  const home = coach ? '/coach/inicio' : '/inicio';
  return [
    { label: 'Inicio', path: home, exact: true },
    { label: 'Problemas', path: coach ? '/coach/problemas-asignados' : '/practicante/problemas-asignados' },
    { label: 'Concursos', path: coach ? '/coach/concursos' : '/concursos' },
    { label: 'Grupos', path: '/grupos' },
    { label: 'Recursos', path: '/recursos' },
    { label: 'Mi perfil', path: coach ? '/coach/perfil' : '/perfil' },
    { label: 'Editar perfil', path: coach ? '/coach/perfil/editar' : '/perfil/editar' },
  ];
}
