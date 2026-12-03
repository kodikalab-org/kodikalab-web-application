import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Outline icons for the voice controls, on the same 24px grid as the rest of the icons. */
const PATHS = {
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6',
  wave: 'M4 10v4M8 6v12M12 3v18M16 7v10M20 10v4',
  speaker: 'M4 9v6h4l5 4V5L8 9H4zM16.500 9a4 4 0 0 1 0 6M18.500 6.500a7.500 7.500 0 0 1 0 11',
  speakerOff: 'M4 9v6h4l5 4V5L8 9H4zM17 9.500l4 5M21 9.500l-4 5',
  stop: 'M7 7h10v10H7z',
} as const;

export type VoiceIconName = keyof typeof PATHS;

/** A decorative icon: the control that holds it provides the accessible name. */
@Component({
  selector: 'app-voice-icon',
  host: { 'aria-hidden': 'true', class: 'inline-flex shrink-0 items-center' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" focusable="false">
    <path [attr.d]="path()" />
  </svg>`,
})
export class VoiceIcon {
  readonly name = input.required<VoiceIconName>();
  readonly size = input(20);
  protected readonly path = computed(() => PATHS[this.name()]);
}
