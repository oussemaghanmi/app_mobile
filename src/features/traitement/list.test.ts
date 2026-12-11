import { buildTreatments, findTreatment } from './list';
import type { PrescriptionHistoryItem } from '@/features/medicaments/types';

const rx = (over: Record<string, unknown> = {}) =>
  ({
    id: 'rx1',
    patient_id: 'p1',
    prescribed_by: 'd1',
    medication: 'MedDemo',
    dosage: '2 comprimés',
    times_of_day: ['08:00:00'],
    start_date: '2026-11-01',
    end_date: null,
    active: true,
    created_at: '2026-11-01T08:00:00Z',
    missed_dose_note: null,
    ...over,
  }) as PrescriptionHistoryItem['current'];
const ver = (n: number, dosage: string) =>
  ({
    id: `v${n}`,
    prescription_id: 'rx1',
    patient_id: 'p1',
    version: n,
    medication: 'MedDemo',
    dosage,
    times_of_day: ['09:00:00'],
    start_date: '2026-10-01',
    end_date: null,
    active: true,
    missed_dose_note: null,
    valid_from: '2026-10-01T09:00:00Z',
    replaced_at: '2026-11-01T09:00:00Z',
    changed_by: 'd1',
  }) as PrescriptionHistoryItem['versions'][number];

describe('buildTreatments', () => {
  it('en cours d’abord ; une prescription arrêtée passe dans les anciens', () => {
    const lists = buildTreatments([
      { current: rx(), versions: [] },
      {
        current: rx({ id: 'rx2', medication: 'Autre', active: false, end_date: '2026-09-30' }),
        versions: [],
      },
    ]);
    expect(lists.current.map((t) => t.key)).toEqual(['rx1']);
    expect(lists.past.map((t) => [t.key, t.kind])).toEqual([['rx2', 'stopped']]);
    expect(lists.past[0].endDate).toBe('2026-09-30');
  });

  it('chaque version antérieure est un ancien traitement, avec SES valeurs d’époque et sa date de mise en vigueur', () => {
    const lists = buildTreatments([
      { current: rx(), versions: [ver(2, '3 comprimés'), ver(1, '1 comprimé')] },
    ]);
    expect(lists.current[0].dosage).toBe('2 comprimés');
    expect(lists.past.map((t) => [t.key, t.version, t.dosage, t.kind])).toEqual([
      ['rx1.v2', 2, '3 comprimés', 'older'],
      ['rx1.v1', 1, '1 comprimé', 'older'],
    ]);
    expect(lists.past[0].timesOfDay).toEqual(['09:00:00']);
    expect(lists.past[0].validFrom).toBe('2026-10-01T09:00:00Z');
    expect(lists.current[0].validFrom).toBeNull();
  });

  it('une prescription arrêtée garde aussi ses versions antérieures', () => {
    const lists = buildTreatments([{ current: rx({ active: false }), versions: [ver(1, '1 comprimé')] }]);
    expect(lists.current).toEqual([]);
    expect(lists.past.map((t) => t.kind)).toEqual(['stopped', 'older']);
  });

  it('aucun historique : deux listes vides', () => {
    expect(buildTreatments([])).toEqual({ current: [], past: [] });
  });

  it('findTreatment retrouve par identifiant d’écran', () => {
    const lists = buildTreatments([{ current: rx(), versions: [ver(1, '1 comprimé')] }]);
    expect(findTreatment(lists, 'rx1.v1')?.version).toBe(1);
    expect(findTreatment(lists, 'rx1')?.version).toBeNull();
    expect(findTreatment(lists, 'x')).toBeUndefined();
  });
});
