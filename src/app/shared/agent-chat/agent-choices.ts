import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { AgentChoiceOption, AgentChoices } from '../../core/agent-api';
import { Icon } from '../icon/icon';

/** Answers the assistant offers, so picking one replaces typing it. */
@Component({
  selector: 'app-agent-choices',
  imports: [Icon],
  host: { class: 'block min-w-0' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div role="group" [attr.aria-label]="choices().prompt">
    @if (choices().prompt.trim() !== answer().trim()) {
      <p class="mt-0 mb-2 font-bold text-kl-heading">{{ choices().prompt }}</p>
    }
    <ul class="m-0 flex list-none flex-col gap-2 p-0">
      @for (option of choices().options; track $index) {
        <li>
          <button
            type="button"
            data-choice
            class="flex min-h-11 w-full items-center gap-3 rounded-xl border border-solid px-3 py-2.5 text-left font-body text-sm text-kl-body transition-[border-color,background-color,scale,opacity] duration-150 ease-out motion-reduce:transition-none"
            [class]="style(option)"
            [disabled]="!active()"
            [attr.aria-disabled]="active() && busy() ? 'true' : null"
            [attr.aria-pressed]="option.message === picked()"
            (click)="choose(option)"
          >
            <span class="flex min-w-0 flex-1 flex-col">
              <span class="font-semibold text-kl-heading wrap-anywhere">{{ option.label }}</span>
              @if (option.detail) {
                <span class="text-xs text-kl-muted wrap-anywhere">{{ option.detail }}</span>
              }
            </span>
            @if (option.message === picked()) {
              <app-icon name="check" class="text-kl-accent-text" />
            } @else if (active()) {
              <app-icon name="arrow" [size]="16" class="text-kl-accent-text" />
            }
          </button>
        </li>
      }
    </ul>
  </div>`,
})
export class AgentChoiceList {
  readonly choices = input.required<AgentChoices>();
  /** The text of the answer, so a prompt that repeats it is not printed twice. */
  readonly answer = input('');
  readonly active = input(false);
  readonly busy = input(false);
  /** The message the user sent right after this answer, if any. */
  readonly picked = input<string | null>(null);
  readonly chosen = output<string>();

  protected style(option: AgentChoiceOption): string {
    if (option.message === this.picked()) return 'border-kl-accent-text bg-kl-accent/25';
    if (!this.active()) return 'border-kl-border bg-transparent opacity-55';
    return 'border-kl-border-strong bg-kl-surface/70 ' + (this.busy()
      ? 'cursor-wait opacity-60'
      : 'cursor-pointer hover:border-kl-accent-text hover:bg-kl-accent/15 active:scale-[0.98]');
  }

  /** While busy the button stays focusable, so a keyboard user does not lose their place. */
  protected choose(option: AgentChoiceOption): void {
    if (this.active() && !this.busy()) this.chosen.emit(option.message);
  }
}
