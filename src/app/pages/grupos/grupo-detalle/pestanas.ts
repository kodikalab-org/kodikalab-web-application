import { CoachGroup, StudyGroupSummary } from '../../../core/teams-api';

/** Pestañas de `/grupos/:id`; la activa vive en `?tab=` para poder enlazarla. */
export type TabGrupo =
  | 'resumen'
  | 'problemas'
  | 'integrantes'
  | 'concursos'
  | 'progreso'
  | 'solicitudes'
  | 'gestion';

/** Qué relación tiene la persona de la sesión con el grupo. */
export type Acceso = 'propio' | 'miembro' | 'visitante';

export interface PestanaGrupo {
  id: TabGrupo;
  etiqueta: string;
  /** Solo el coach dueño del grupo la ve. */
  soloCoach?: boolean;
}

export const PESTANAS: readonly PestanaGrupo[] = [
  { id: 'resumen', etiqueta: 'Resumen' },
  { id: 'problemas', etiqueta: 'Problemas' },
  { id: 'integrantes', etiqueta: 'Integrantes' },
  { id: 'concursos', etiqueta: 'Concursos' },
  { id: 'progreso', etiqueta: 'Progreso' },
  { id: 'solicitudes', etiqueta: 'Solicitudes', soloCoach: true },
  { id: 'gestion', etiqueta: 'Gestión', soloCoach: true },
];

/** Pestañas visibles según el acceso: el visitante no ve ninguna, el integrante no ve las del coach. */
export function pestanasPara(acceso: Acceso): readonly PestanaGrupo[] {
  if (acceso === 'visitante') return [];
  return PESTANAS.filter((pestana) => acceso === 'propio' || !pestana.soloCoach);
}

/** Una pestaña desconocida o que el acceso no permite cae en «Resumen». */
export function tabDesdeParametro(valor: string | null, acceso: Acceso): TabGrupo {
  return pestanasPara(acceso).find((pestana) => pestana.id === valor)?.id ?? 'resumen';
}

/** Datos del grupo que usan las pestañas; el código y las solicitudes solo llegan al coach dueño. */
export type VistaGrupo = StudyGroupSummary & Partial<Pick<CoachGroup, 'invitationCode' | 'pendingRequests'>>;

export function etiquetaVisibilidad(visibility: StudyGroupSummary['visibility']): string {
  return visibility === 'PUBLICO' ? 'Público' : 'Protegido';
}

export function fechaCorta(valor: string | null | undefined): string {
  if (!valor) return '—';
  return new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium' }).format(new Date(valor));
}

export const CLASE_TARJETA =
  'rounded-2xl border border-solid border-[var(--kl-line)] bg-linear-to-b from-[var(--kl-card-from)]/60 to-[var(--kl-card-to)]/80';
