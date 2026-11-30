import { availableDaysFromLabels, labelsFromAvailableDays, labelFromPreferredTime, preferredTimeFromLabel } from './profile-mapping';

describe('profile-mapping', () => {
  it('maps UI time labels to API values and back', () => {
    expect(preferredTimeFromLabel('Mañana')).toBe('MANANA');
    expect(preferredTimeFromLabel('Noche')).toBe('NOCHE');
    expect(preferredTimeFromLabel(null)).toBeNull();
    expect(preferredTimeFromLabel('otra')).toBeNull();
    expect(labelFromPreferredTime('TARDE')).toBe('Tarde');
    expect(labelFromPreferredTime(undefined)).toBeNull();
  });

  it('maps UI day labels to API values and back', () => {
    expect(availableDaysFromLabels(['Lun', 'Mié', 'Sáb'])).toEqual(['LUN', 'MIE', 'SAB']);
    expect(availableDaysFromLabels([])).toEqual([]);
    expect(labelsFromAvailableDays(['VIE', 'DOM'])).toEqual(['Vie', 'Dom']);
    expect(labelsFromAvailableDays(null)).toEqual([]);
  });
});
