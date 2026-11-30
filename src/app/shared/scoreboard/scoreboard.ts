import { Component, computed, input, signal } from '@angular/core';
import { Scoreboard, ScoreboardRow } from '../../core/competitions-api';
import { plural } from '../plural';
import { KlTableStyles } from '../table/table-styles';
import { cellClass, cellLabel, cellText, filterRows, isTiedWithPrevious } from './scoreboard-model';

const STATUS_LABEL = { PROGRAMADA: 'Programado', EN_CURSO: 'En curso', FINALIZADA: 'Finalizado' } as const;
const STATUS_BADGE = {
  EN_CURSO: 'border-green-400/50 bg-green-400/10 text-green-300',
  PROGRAMADA: 'border-kl-accent-text/50 bg-kl-accent/15 text-kl-accent-text',
  FINALIZADA: 'border-kl-border-strong bg-white/4 text-kl-muted',
} as const;

const HOUR_MINUTE = new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false });

/** ICPC-style scoreboard: balloon per problem, `attempts/minute` cells, first-solve star, total and penalty. */
@Component({
  selector: 'kl-scoreboard',
  imports: [KlTableStyles],
  templateUrl: './scoreboard.html',
  styleUrl: './scoreboard.css',
})
export class KlScoreboard {
  readonly data = input.required<Scoreboard>();
  /** Id of the signed-in user: their row is highlighted. */
  readonly myUserId = input<number | null>(null);
  /** "Termina en …" text owned by the page, shown beside the state. */
  readonly countdown = input('');

  protected readonly query = signal('');
  protected readonly statusLabel = STATUS_LABEL;
  protected readonly statusBadge = STATUS_BADGE;
  protected readonly cellText = cellText;
  protected readonly cellLabel = cellLabel;
  protected readonly cellClass = cellClass;

  protected readonly isIoi = computed(() => this.data().penaltyRule === 'IOI_POINTS');
  protected readonly rows = computed(() => filterRows(this.data().rows, this.query()));
  protected readonly count = computed(() => plural(this.data().rows.length, 'participante', 'participantes'));
  protected readonly frozenAt = computed(() => {
    const at = Date.parse(this.data().freezeStartsAt ?? '');
    return Number.isNaN(at) ? '' : HOUR_MINUTE.format(at);
  });

  protected setQuery(event: Event) {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected isMine(row: ScoreboardRow): boolean {
    const id = this.myUserId();
    return id !== null && row.userId === id;
  }

  protected tied(index: number): boolean {
    return isTiedWithPrevious(this.rows(), index);
  }

  /** Position in words, saying so when it is shared, for assistive technology. */
  protected positionLabel(row: ScoreboardRow, index: number): string {
    const rows = this.rows();
    const shared = this.tied(index) || (index + 1 < rows.length && rows[index + 1].position === row.position);
    return shared ? `Puesto ${row.position}, empatado` : `Puesto ${row.position}`;
  }
}
