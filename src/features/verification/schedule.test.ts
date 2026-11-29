// Planification « Allez-vous bien ? » (#120) : heure choisie, plage de silence, passage de minuit.
import { inQuietWindow, nextCheckin, parseTime } from './schedule';

const at = (h: number, m = 0, day = 29) => new Date(2026, 10, day, h, m, 0, 0);

describe('parseTime', () => {
  it('lit HH:MM et HH:MM:SS (format de la base)', () => {
    expect(parseTime('09:30')).toBe(570);
    expect(parseTime('09:30:00')).toBe(570);
    expect(parseTime('24:00')).toBeNull();
    expect(parseTime(null)).toBeNull();
  });
});

describe('plage de silence', () => {
  it('dans la journée et à cheval sur minuit', () => {
    expect(inQuietWindow(parseTime('13:30')!, parseTime('13:00'), parseTime('15:00'))).toBe(true);
    expect(inQuietWindow(parseTime('23:30')!, parseTime('22:00'), parseTime('07:00'))).toBe(true);
    expect(inQuietWindow(parseTime('06:59')!, parseTime('22:00'), parseTime('07:00'))).toBe(true);
    expect(inQuietWindow(parseTime('07:00')!, parseTime('22:00'), parseTime('07:00'))).toBe(false);
    expect(inQuietWindow(parseTime('12:00')!, null, null)).toBe(false);
  });
});

describe('prochaine vérification', () => {
  it("aujourd'hui si l'heure n'est pas passée, sinon demain", () => {
    expect(nextCheckin(at(8), { checkTime: '09:30' })).toEqual(at(9, 30));
    expect(nextCheckin(at(10), { checkTime: '09:30' })).toEqual(at(9, 30, 30));
    expect(nextCheckin(at(9, 30), { checkTime: '09:30' })).toEqual(at(9, 30, 30));
  });
  it('heure choisie dans la plage de silence : reportée à sa fin', () => {
    expect(nextCheckin(at(20), { checkTime: '23:00', quietStart: '22:00', quietEnd: '07:00' })).toEqual(
      at(7, 0, 30),
    );
  });
  it('heure hors de la plage : inchangée', () => {
    expect(nextCheckin(at(6), { checkTime: '09:30', quietStart: '22:00', quietEnd: '07:00' })).toEqual(
      at(9, 30),
    );
  });
  it('heure invalide : aucune vérification', () => {
    expect(nextCheckin(at(6), { checkTime: '' })).toBeNull();
  });
});
