import { matchesFilter, matchesQuery, panelStats, sortSummaries, summarize, type PanelData } from './triage';

const NOW = new Date('2026-12-08T12:00:00');
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600_000).toISOString();
const empty = (): PanelData => ({
  symptoms: [],
  moods: [],
  intakes: [],
  events: [],
  zones: [],
  appointments: [],
  notes: [],
});
const patients = [
  { id: 'a', first_name: 'Amina', last_name: 'Ben Ali' },
  { id: 'b', first_name: 'Béchir', last_name: 'Trabelsi' },
  { id: 'c', first_name: 'Chiraz', last_name: 'Mejri' },
];

describe('summarize', () => {
  it('classe « urgent » un patient avec une sortie de zone ouverte, et ignore les retours en zone', () => {
    const data = empty();
    data.events.push(
      { id: 'e1', patient_id: 'a', kind: 'zone_exit', created_at: hoursAgo(1) },
      { id: 'e2', patient_id: 'b', kind: 'zone_return', created_at: hoursAgo(1) },
    );
    data.symptoms.push({ patient_id: 'b', logged_at: hoursAgo(2), pain_level: 2, stools_per_day: 2 });
    const [a, b] = summarize(patients, data, NOW);
    expect(a.level).toBe('urgent');
    expect(a.reasons).toContain('zone_exit');
    expect(b.openAlerts).toHaveLength(0);
    expect(b.level).toBe('stable');
  });

  it('douleur forte récente = urgent ; douleur forte ancienne = ignorée', () => {
    const data = empty();
    data.symptoms.push(
      { patient_id: 'a', logged_at: hoursAgo(10), pain_level: 9, stools_per_day: 3 },
      { patient_id: 'b', logged_at: hoursAgo(24 * 5), pain_level: 9, stools_per_day: 3 },
      { patient_id: 'b', logged_at: hoursAgo(5), pain_level: 1, stools_per_day: 2 },
    );
    const [a, b] = summarize(patients, data, NOW);
    expect(a.reasons).toContain('pain_high');
    expect(a.level).toBe('urgent');
    expect(b.reasons).not.toContain('pain_high');
    expect(b.lastPain).toBe(1);
  });

  it('observance faible, humeur basse et silence = à surveiller', () => {
    const data = empty();
    data.intakes.push(
      { patient_id: 'a', scheduled_at: hoursAgo(30), status: 'taken' },
      { patient_id: 'a', scheduled_at: hoursAgo(20), status: 'pending' },
      { patient_id: 'a', scheduled_at: hoursAgo(10), status: 'skipped' },
    );
    data.moods.push({ patient_id: 'a', day: '2026-12-07', mood: 2 });
    const [a, , c] = summarize(patients, data, NOW);
    expect(a.adherence7).toBe(33);
    expect(a.reasons).toEqual(expect.arrayContaining(['adherence_low', 'mood_low']));
    expect(a.level).toBe('watch');
    expect(c.reasons).toEqual(['silent']);
    expect(c.lastActivity).toBeNull();
  });

  it('compte les zones sans jamais lire de coordonnées et trouve le prochain rendez-vous', () => {
    const data = empty();
    data.zones.push(
      { patient_id: 'a', status: 'active' },
      { patient_id: 'a', status: 'proposed' },
      { patient_id: 'a', status: 'disabled' },
    );
    data.appointments.push(
      { patient_id: 'a', starts_at: hoursAgo(-48) },
      { patient_id: 'a', starts_at: hoursAgo(-24) },
      { patient_id: 'a', starts_at: hoursAgo(24) },
    );
    const [a] = summarize(patients, data, NOW);
    expect(a.activeZones).toBe(1);
    expect(a.proposedZones).toBe(1);
    expect(a.nextAppointment).toBe(hoursAgo(-24));
  });
});

describe('filtres, recherche, tri et statistiques', () => {
  const data = empty();
  data.events.push({ id: 'e1', patient_id: 'c', kind: 'sos', created_at: hoursAgo(1) });
  data.symptoms.push(
    { patient_id: 'a', logged_at: hoursAgo(3), pain_level: 7, stools_per_day: 2 },
    { patient_id: 'b', logged_at: hoursAgo(3), pain_level: 1, stools_per_day: 1 },
  );
  data.zones.push({ patient_id: 'b', status: 'active' });
  data.intakes.push({ patient_id: 'b', scheduled_at: hoursAgo(5), status: 'taken' });
  data.appointments.push({ patient_id: 'b', starts_at: hoursAgo(-30) });
  const list = summarize(patients, data, NOW);

  it('trie par urgence : SOS, puis à surveiller, puis stable', () => {
    expect(sortSummaries(list, 'urgency').map((s) => s.id)).toEqual(['c', 'a', 'b']);
  });

  it('trie par nom de famille', () => {
    expect(sortSummaries(list, 'name').map((s) => s.lastName)).toEqual(['Ben Ali', 'Mejri', 'Trabelsi']);
  });

  it('filtre', () => {
    const ids = (f: Parameters<typeof matchesFilter>[1]) =>
      list.filter((s) => matchesFilter(s, f, NOW)).map((s) => s.id);
    expect(ids('urgent')).toEqual(['c']);
    expect(ids('watch')).toEqual(['a']);
    expect(ids('alerts')).toEqual(['c']);
    expect(ids('appointments')).toEqual(['b']);
    expect(ids('no_zone')).toEqual(['a', 'c']);
  });

  it('recherche sans accents ni casse, prénom ou nom', () => {
    expect(list.filter((s) => matchesQuery(s, 'bechir')).map((s) => s.id)).toEqual(['b']);
    expect(list.filter((s) => matchesQuery(s, 'MEJRI chi')).map((s) => s.id)).toEqual(['c']);
    expect(list.filter((s) => matchesQuery(s, '  ')).length).toBe(3);
  });

  it('statistiques du tableau de bord', () => {
    expect(panelStats(list, NOW)).toEqual({
      patients: 3,
      urgent: 1,
      watch: 1,
      openAlerts: 1,
      adherence: 100,
      appointmentsWeek: 1,
      withoutZone: 2,
    });
  });
});
