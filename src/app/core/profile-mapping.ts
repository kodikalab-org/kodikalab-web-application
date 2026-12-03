import { PractitionerProfile } from './api';

type PreferredTime = NonNullable<PractitionerProfile['preferredTime']>;
type AvailableDay = NonNullable<PractitionerProfile['availableDays']>[number];

export const TIME_VALUES: readonly PreferredTime[] = ['MANANA', 'TARDE', 'NOCHE'];
export const TIME_LABELS: readonly string[] = ['Mañana', 'Tarde', 'Noche'];
export const DAY_VALUES: readonly AvailableDay[] = ['LUN', 'MAR', 'MIE', 'JUE', 'VIE', 'SAB', 'DOM'];
export const DAY_LABELS: readonly string[] = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

/** UI label ("Mañana") to the API value ("MANANA"); null when unset or unknown. */
export function preferredTimeFromLabel(label: string | null | undefined): PreferredTime | null {
  return TIME_VALUES[TIME_LABELS.indexOf(label ?? '')] ?? null;
}

export function labelFromPreferredTime(value: PreferredTime | null | undefined): string | null {
  return TIME_LABELS[TIME_VALUES.indexOf(value as PreferredTime)] ?? null;
}

export function availableDaysFromLabels(labels: readonly string[]): AvailableDay[] {
  return labels.map((label) => DAY_VALUES[DAY_LABELS.indexOf(label)]).filter((day): day is AvailableDay => !!day);
}

export function labelsFromAvailableDays(values: readonly AvailableDay[] | null | undefined): string[] {
  return (values ?? []).map((value) => DAY_LABELS[DAY_VALUES.indexOf(value)]).filter((label): label is string => !!label);
}
