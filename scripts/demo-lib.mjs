// Fonctions pures du script de démonstration locale (scripts/demo.mjs), testées dans demo-lib.test.mjs.
import { networkInterfaces } from 'node:os';

/** Lit la sortie « supabase status -o env » (lignes NOM="valeur"). */
export function parseStatusEnv(text) {
  const out = {};
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*"?(.*?)"?\s*$/.exec(line);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

/** Première adresse IPv4 du PC sur le réseau local (celle que le téléphone peut joindre). */
export function lanAddress(interfaces = networkInterfaces()) {
  const candidates = [];
  for (const [name, list] of Object.entries(interfaces)) {
    for (const a of list ?? []) {
      if ((a.family === 'IPv4' || a.family === 4) && !a.internal)
        candidates.push({ name, address: a.address });
    }
  }
  // Ordre de préférence : partage de connexion iPhone (172.20.10.0/28), puis réseaux domestiques ou partage Android
  // (192.168.x, 10.x), puis le reste ; les cartes virtuelles (Docker, WSL, Hyper-V, VirtualBox, VMware, VPN) en dernier,
  // car le téléphone ne peut pas les joindre.
  const virtual =
    /docker|br-|veth|vethernet|wsl|hyper-v|virtualbox|vbox|vmware|vmnet|virbr|loopback|tailscale|zerotier|tun|tap|utun|wireguard|vpn/i;
  const score = (c) =>
    virtual.test(c.name)
      ? 9
      : /^172\.20\.10\./.test(c.address)
        ? 0
        : /^192\.168\./.test(c.address)
          ? 1
          : /^10\./.test(c.address)
            ? 2
            : /^172\.(1[6-9]|2\d|3[01])\./.test(c.address)
              ? 3
              : 4;
  candidates.sort((a, b) => score(a) - score(b));
  return candidates[0]?.address ?? null;
}

/** Remplace l'hôte local de l'URL de l'API par l'adresse du PC sur le réseau. */
export function apiUrlForPhone(apiUrl, lan) {
  const u = new URL(apiUrl);
  if (lan) u.hostname = lan;
  return u.origin;
}

export function envFile({ url, anonKey }) {
  return [
    '# Généré par « npm run demo » : base Supabase LOCALE (Docker), données de démonstration seulement.',
    '# Supprimer ce fichier pour revenir au .env habituel. Ne jamais y mettre la clé service_role.',
    `VITE_SUPABASE_URL=${url}`,
    `VITE_SUPABASE_ANON_KEY=${anonKey}`,
    '',
  ].join('\n');
}

/** Comptes de démonstration (fictifs). Le mot de passe est commun et affiché dans le terminal. */
export const DEMO_PASSWORD = 'demo-croncare-2026';
export const DEMO_ACCOUNTS = [
  { key: 'patient', email: 'patiente@demo.croncare', role: 'patient', first: 'Amina', last: 'Ben Salah' },
  { key: 'doctor', email: 'medecin@demo.croncare', role: 'doctor', first: 'Karim', last: 'Trabelsi' },
  { key: 'nurse', email: 'infirmiere@demo.croncare', role: 'nurse', first: 'Leila', last: 'Mansour' },
  { key: 'relative', email: 'proche@demo.croncare', role: 'patient', first: 'Sami', last: 'Ben Salah' },
];

const iso = (d) => d.toISOString();
const day = (d) => d.toISOString().slice(0, 10);

/** Données fictives de la patiente sur 21 jours (déterministes, sans aucune valeur médicale). */
export function demoRows(ids, now = new Date()) {
  const daysAgo = (n, h = 12, m = 0) => {
    const d = new Date(now);
    d.setDate(d.getDate() - n);
    d.setHours(h, m, 0, 0);
    return d;
  };
  const pain = [3, 4, 3, 5, 4, 3, 2, 3, 4, 3, 2, 2, 3, 4, 5, 4, 3, 3, 2, 3, 3];
  const stools = [3, 3, 2, 4, 3, 3, 2, 2, 3, 3, 2, 2, 2, 3, 4, 3, 3, 2, 2, 2, 3];
  const mood = [3, 3, 4, 2, 3, 4, 4, 4, 3, 3, 4, 5, 4, 3, 2, 3, 3, 4, 4, 4, 4];
  const prescription = {
    patient_id: ids.patient,
    prescribed_by: ids.doctor,
    medication: 'Traitement de démonstration',
    dosage: '1 comprimé',
    times_of_day: ['08:00', '20:00'],
    start_date: day(daysAgo(30)),
  };
  return {
    prescription,
    symptoms: pain.map((p, i) => ({
      patient_id: ids.patient,
      logged_at: iso(daysAgo(20 - i, 19)),
      pain_level: p,
      stools_per_day: stools[i],
    })),
    moods: mood.map((v, i) => ({ patient_id: ids.patient, day: day(daysAgo(20 - i)), mood: v })),
    intakes: (prescriptionId) =>
      Array.from({ length: 14 }, (_, i) => 13 - i).flatMap((n) =>
        [8, 20].map((h) => {
          const at = daysAgo(n, h);
          const past = at <= now;
          const taken = past && !(n === 4 && h === 20) && !(n === 9 && h === 8);
          return {
            prescription_id: prescriptionId,
            patient_id: ids.patient,
            scheduled_at: iso(at),
            status: taken ? 'taken' : 'pending',
            taken_at: taken ? iso(new Date(at.getTime() + 10 * 60_000)) : null,
          };
        }),
      ),
    appointment: {
      patient_id: ids.patient,
      professional_id: ids.doctor,
      starts_at: iso(daysAgo(-3, 10, 30)),
      duration_minutes: 30,
      location: 'Consultation (démonstration)',
    },
    note: { patient_id: ids.patient, nurse_id: ids.nurse, content: 'Observation de démonstration.' },
    circle: { patient_id: ids.patient, member_id: ids.relative, receives_alerts: true },
  };
}
