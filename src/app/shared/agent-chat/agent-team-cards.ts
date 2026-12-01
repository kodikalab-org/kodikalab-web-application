import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AgentTeam } from '../../core/agent-api';

/** Groups found by the assistant, in the order the server sent them. Nothing is computed here. */
@Component({
  selector: 'app-agent-team-cards',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-2' },
  template: `
    @if (!teams().length) {
      <p class="m-0 rounded-xl border border-dashed border-kl-border-strong p-3 text-kl-muted">
        No hay grupos elegibles para esta búsqueda. Puedes ajustar tu solicitud o volver a intentarlo más tarde.
      </p>
    }
    <ul class="m-0 flex list-none flex-col gap-2 p-0">
      @for (team of teams(); track team.groupId) {
        <li [attr.data-team-id]="team.groupId" class="rounded-xl border border-solid border-kl-border-strong bg-kl-surface/70 p-3">
          <div class="flex flex-wrap items-center gap-2">
            <a class="font-bold text-kl-heading wrap-anywhere" [routerLink]="['/grupos', team.groupId]">{{ team.name }}</a>
            @if (full(team)) {
              <span class="rounded-full border border-solid border-red-400/50 bg-red-400/10 px-2.5 py-0.5 text-[11px] text-red-300">Lleno</span>
            }
          </div>
          @if (summary(team); as text) {
            <p class="mt-1 mb-0 text-xs text-kl-muted">{{ text }}</p>
          }
          @for (difference of team.differences ?? []; track $index) {
            <p class="mt-1 mb-0 text-xs">{{ difference }}</p>
          }
        </li>
      }
    </ul>`,
})
export class AgentTeamCards {
  readonly teams = input.required<AgentTeam[]>();

  protected summary(team: AgentTeam): string {
    return [team.expectedLevel, team.sessionSchedule].filter(Boolean).join(' · ');
  }

  protected full(team: AgentTeam): boolean {
    return typeof team.maxCapacity === 'number' && typeof team.activeMembers === 'number' && team.activeMembers >= team.maxCapacity;
  }
}
