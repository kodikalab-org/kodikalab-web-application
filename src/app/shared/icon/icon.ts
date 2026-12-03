import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Outline icons on a 24px grid. They take the color of the surrounding text. */
export const ICONS = {
  arrow: 'M5 12h14M13 6l6 6-6 6',
  back: 'M19 12H5M11 6l-6 6 6 6',
  chart: 'M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-3',
  chat: 'M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-7l-5 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6L6 18',
  code: 'M9 7l-5 5 5 5M15 7l5 5-5 5',
  copy: 'M9 9h10a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zM5 15H4V5a1 1 0 0 1 1-1h10v1',
  edit: 'M4 20h4L19 9l-4-4L4 16v4M13.5 6.5l4 4',
  eraser: 'M8 20h12M5 15l9-10 6 5-9 10H8l-3-3zM10 10l6 5',
  expand: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',
  external: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  eye: 'M2.500 12S6 5.5 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
  history: 'M4 12a8 8 0 1 0 2.4-5.700L4 8.500M4 4v4.500h4.500M12 8v4.500l3 2',
  link: 'M10 14a4 4 0 0 0 6 .500l3-3a4 4 0 0 0-5.700-5.700L12 7M14 10a4 4 0 0 0-6-.500l-3 3a4 4 0 0 0 5.700 5.700L12 17',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.010M4 12h.010M4 18h.010',
  login: 'M14 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5M4 12h11M11 8l4 4-4 4',
  message: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5',
  newChat: 'M12 5H5a1 1 0 0 0-1 1v13l4-3h10a1 1 0 0 0 1-1v-3M18 3v8M14 7h8',
  plus: 'M12 5v14M5 12h14',
  retry: 'M20 12a8 8 0 1 1-2.400-5.700L20 8.500M20 4v4.500h-4.500',
  save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M16 16l4 4',
  send: 'M21 3L10 14M21 3l-7 18-4-7-7-4z',
  settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4',
  skip: 'M5 6l7 6-7 6zM13 6l7 6-7 6z',
  swap: 'M7 7h13l-3-3M17 17H4l3 3',
  trash: 'M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  trophy: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8M9 17h6',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4 20a8 8 0 0 1 16 0',
  userMinus: 'M10 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M3 20a7 7 0 0 1 14 0M16 9h6',
  userPlus: 'M10 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M3 20a7 7 0 0 1 14 0M19 6v6M16 9h6',
  users: 'M9 5a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7M3 20a6 6 0 0 1 12 0M16 5.500a3.500 3.500 0 0 1 0 6.500M17 14.500a6 6 0 0 1 4 5.500',
} as const;

export type IconName = keyof typeof ICONS;

/** A decorative icon: the control that holds it provides the accessible name. */
@Component({
  selector: 'app-icon',
  host: { 'aria-hidden': 'true', class: 'inline-flex shrink-0 items-center' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" focusable="false">
    <path [attr.d]="path()" />
  </svg>`,
})
export class Icon {
  readonly name = input.required<IconName>();
  readonly size = input(18);
  protected readonly path = computed(() => ICONS[this.name()]);
}
