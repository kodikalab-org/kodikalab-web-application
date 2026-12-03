import { DOCUMENT } from '@angular/common';
import { Injectable, effect, inject, linkedSignal, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { AgentChatStore } from './agent-chat-store';
import { Role } from './api';
import { Session } from './session';

/** `[route for the coach, route for the practitioner, label]`; `null` means the role is not allowed. */
type Destination = readonly [coach: string | null, practitioner: string | null, label: string];

const DESTINATIONS: ReadonlyMap<string, Destination> = new Map<string, Destination>([
  ['HOME', ['/coach/inicio', '/inicio', 'Inicio']],
  ['GROUPS', ['/grupos', '/grupos', 'Grupos']],
  ['RANKING', [null, '/ranking', 'Ranking']],
  ['PROFILE', ['/coach/perfil', '/perfil', 'Mi perfil']],
  ['ASSIGNED_PROBLEMS', ['/coach/problemas-asignados', '/practicante/problemas-asignados', 'Problemas']],
  ['CONTESTS', ['/coach/concursos', '/concursos', 'Concursos']],
  ['CREATE_GROUP', ['/coach/grupos/crear', null, 'Crear grupo']],
  ['OFFICIAL_RESULTS', ['/coach/competencias', null, 'Resultados oficiales']],
  ['GROUP_REQUESTS', ['/coach/grupos/solicitudes', null, 'Solicitudes']],
  ['ASSIGN_PROBLEMS', ['/coach/asignar-problema', null, 'Asignar problemas']],
  ['PERFORMANCE', ['/coach/rendimiento', null, 'Rendimiento']],
  ['HOME_PENDING_REQUESTS', ['/coach/inicio#problemas', null, 'Solicitudes pendientes']],
  ['HOME_WEAK_TOPICS', ['/coach/inicio#progreso', null, 'Temas por reforzar']],
  ['HOME_MY_TEAMS', ['/coach/inicio#grupos', null, 'Mis grupos']],
  ['HOME_UPCOMING_CONTESTS', ['/coach/inicio#competencias', null, 'Próximas competencias']],
  ['PROGRESS', [null, '/progreso', 'Progreso por tema']],
  ['RESOURCES', ['/recursos', '/recursos', 'Recursos']],
  ['HOME_RECOMMENDED', [null, '/inicio#problemas', 'Problemas recomendados']],
  ['HOME_PROGRESS', [null, '/inicio#progreso', 'Mi progreso en Inicio']],
  ['HOME_MY_GROUPS', [null, '/inicio#grupos', 'Mis grupos']],
]);

const CHART_KEY = 'LAST_CHART';
const CHART_SELECTOR = '[data-agent-chart]';
const SMALL_SCREEN = '(max-width: 639px)';
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
const ASSISTANT_PAGE = /^\/(coach\/)?asistente$/;
const RETRY_MS = 100;
const MAX_ATTEMPTS = 30;
const PULSE_CLASS = 'kl-agent-pulse';
const PULSE_MS = 2000;
const LEAVE_QUESTION = 'Tienes cambios sin guardar en esta pantalla. ¿Quieres salir y perderlos?';

/**
 * Screens whose edits are lost when the user leaves, with what shows there is something to lose. They are read from
 * the DOM because the pages expose no common "dirty" state; Angular marks edited reactive forms with `ng-dirty`.
 * A `null` selector means that reaching the screen already implies work in progress.
 */
const UNSAVED: readonly { screen: RegExp; selector: string | null; flow?: string }[] = [
  // The selection belongs to the assignment flow, so moving between its steps keeps it.
  { screen: /^\/coach\/asignar-problema$/, selector: 'aside[aria-label="Problemas seleccionados"] li',
    flow: '/coach/asignar-problema' },
  { screen: /^\/coach\/asignar-problema\/(configurar|confirmar)$/, selector: null, flow: '/coach/asignar-problema' },
  { screen: /^\/coach\/concursos\/nuevo$/, selector: 'form.ng-dirty, app-problem-picker tbody tr' },
  {
    screen: /^\/(coach\/grupos\/crear|(coach\/)?perfil\/editar|coach\/competencias)$/,
    selector: 'form.ng-dirty',
  },
  { screen: /^\/(concursos\/[^/]+\/[^/]+|practicante\/problemas-asignados\/detalle\/[^/]+)$/, selector: 'form.ng-dirty' },
  // Messages typed in plain text boxes, outside any reactive form.
  { screen: /^\/(grupos|coach\/grupos\/solicitudes)$/, selector: 'textarea' },
];

function hasUnsavedChanges(document: Document, from: string, to: string): boolean {
  if (from === to) return false;
  return UNSAVED.some(({ screen, selector, flow }) => {
    if (!screen.test(from) || (flow && (to === flow || to.startsWith(`${flow}/`)))) return false;
    if (selector === null) return true;
    return Array.from(document.querySelectorAll(selector)).some((element) =>
      !element.closest('app-agent-panel, app-agent-chat') &&
      (element.tagName !== 'TEXTAREA' || !!(element as HTMLTextAreaElement).value.trim()));
  });
}

const pathOf = (url: string) => url.split(/[?#]/)[0];

/** Seam shared by the chat artifacts and the navigation feature. */
@Injectable({ providedIn: 'root' })
export class AgentNavigator {
  private readonly router = inject(Router);
  private readonly session = inject(Session);
  private readonly store = inject(AgentChatStore);
  private readonly document = inject(DOCUMENT);

  /** The last move made by the assistant, offered as "Volver"; `null` when there is none. */
  readonly trip = linkedSignal<unknown, { label: string } | null>({
    source: () => this.session.account(),
    computation: () => null,
  });

  /** Where "Volver" leads and where the last move arrived. */
  private origin = '';
  private destinationUrl = '';
  private pendingReveal?: ReturnType<typeof setTimeout>;
  private handledMessage = Math.max(0, ...this.store.messages().map((message) => message.id));

  constructor() {
    effect(() => {
      // Message ids only grow, so a re-rendered or reopened conversation never moves the user again.
      const latest = this.store.messages().at(-1);
      if (!latest || latest.id <= this.handledMessage) return;
      this.handledMessage = latest.id;
      const destination = latest.response?.navigation?.destination;
      if (destination) untracked(() => this.go(destination));
    });
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      takeUntilDestroyed(),
    ).subscribe((event) => {
      if (event.urlAfterRedirects !== this.destinationUrl) this.trip.set(null);
    });
  }

  /** Moves to an allowed destination of the signed-in role; `false` when it is unknown or not allowed. */
  go(destination: string): boolean {
    const role: Role | undefined = this.session.demo() ? undefined : this.session.account()?.role;
    if (!role) return false;
    if (destination === CHART_KEY) return this.showLastChart();
    const entry = DESTINATIONS.get(destination);
    const url = entry?.[role === 'COACH' ? 0 : 1];
    if (!entry || !url) return false;

    const from = this.router.url;
    const [path, fragment] = url.split('#');
    if (!this.mayLeave(from, path)) return false;
    const section = fragment ? `#${fragment}` : null;
    if (from === url) {
      this.arrive(from, section);
      return true;
    }
    this.destinationUrl = url;
    this.trip.set(null);
    void this.router.navigateByUrl(url).then((moved) => {
      // A guard may refuse or redirect; the notice must never claim a move that did not happen.
      if (!moved || this.router.url !== url) return;
      this.origin = from;
      this.trip.set({ label: entry[2] });
      this.arrive(from, section);
    });
    return true;
  }

  back(): void {
    if (!this.trip() || !this.mayLeave(this.router.url, pathOf(this.origin))) return;
    this.cancelReveal();
    this.trip.set(null);
    if (ASSISTANT_PAGE.test(pathOf(this.origin))) this.store.panelOpen.set(false);
    void this.router.navigateByUrl(this.origin);
  }

  private mayLeave(from: string, to: string): boolean {
    if (!hasUnsavedChanges(this.document, pathOf(from), to)) return true;
    return this.document.defaultView?.confirm(LEAVE_QUESTION) ?? false;
  }

  private arrive(from: string, section: string | null): void {
    if (this.matches(SMALL_SCREEN)) this.store.panelOpen.set(false);
    else if (ASSISTANT_PAGE.test(pathOf(from))) this.store.panelOpen.set(true);
    this.cancelReveal();
    if (section) this.reveal(section);
  }

  private showLastChart(): boolean {
    if (!this.store.messages().some((message) => message.response?.chart)) return false;
    if (!ASSISTANT_PAGE.test(pathOf(this.router.url))) this.store.panelOpen.set(true);
    this.cancelReveal();
    this.reveal(CHART_SELECTOR);
    return true;
  }

  /** Waits for lazily rendered content a limited number of times, then gives up. */
  private reveal(selector: string, attempt = 1): void {
    this.pendingReveal = setTimeout(() => {
      const matches = this.document.querySelectorAll(selector);
      const target = matches[matches.length - 1];
      if (target) this.highlight(target);
      else if (attempt < MAX_ATTEMPTS) this.reveal(selector, attempt + 1);
    }, RETRY_MS);
  }

  private cancelReveal(): void {
    clearTimeout(this.pendingReveal);
  }

  private highlight(target: Element): void {
    const reduced = this.matches(REDUCED_MOTION);
    target.scrollIntoView?.({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    if (reduced) return;
    target.classList.add(PULSE_CLASS);
    setTimeout(() => target.classList.remove(PULSE_CLASS), PULSE_MS);
  }

  private matches(query: string): boolean {
    return this.document.defaultView?.matchMedia?.(query).matches ?? false;
  }
}
