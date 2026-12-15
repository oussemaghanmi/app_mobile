#!/usr/bin/env node
// « npm run demo » : CrohnCare sur votre PC et votre téléphone, en une commande, SANS compte en ligne.
//   1. démarre une base Supabase LOCALE (Docker) et y installe toutes les migrations (les données locales sont
//      remises à zéro, sauf avec --keep) ;
//   2. crée des comptes de démonstration et des données fictives (aucune vraie donnée de patient) ;
//   3. écrit .env.local avec l'adresse du PC sur le réseau, pour que le téléphone joigne la base ;
//   4. lance l'application (Vite) et affiche l'adresse et un code QR à scanner avec le téléphone.
// Prérequis : Node 20+, Docker Desktop démarré, téléphone sur le même réseau que le PC.
// La clé service_role locale sert seulement à créer les comptes de démonstration ; elle n'est écrite nulle part.
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import {
  apiUrlForPhone,
  DEMO_ACCOUNTS,
  DEMO_PASSWORD,
  demoRows,
  envFile,
  lanAddress,
  parseStatusEnv,
} from './demo-lib.mjs';

const keep = process.argv.includes('--keep');
const say = (msg) => console.log(`\n▶ ${msg}`);
const fail = (msg) => {
  console.error(`\n✖ ${msg}`);
  process.exit(1);
};
const run = (cmd, args, opts = {}) =>
  spawnSync(cmd, args, {
    stdio: opts.capture ? 'pipe' : 'inherit',
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });

// ---------- 1. Docker et base locale ----------
say('Vérification de Docker');
if (run('docker', ['info'], { capture: true }).status !== 0)
  fail(
    'Docker ne répond pas. Installez et démarrez Docker Desktop (https://www.docker.com/products/docker-desktop/), puis relancez « npm run demo ».',
  );

say('Démarrage de la base Supabase locale (la première fois, le téléchargement prend plusieurs minutes)');
if (run('npx', ['--yes', 'supabase', 'start']).status !== 0)
  fail('« supabase start » a échoué (voir le message ci-dessus).');
if (!keep) {
  say(
    'Installation des tables (migrations) et des contenus de base ; les données locales précédentes sont effacées',
  );
  if (run('npx', ['--yes', 'supabase', 'db', 'reset']).status !== 0) fail('« supabase db reset » a échoué.');
}

const status = run('npx', ['--yes', 'supabase', 'status', '-o', 'env'], { capture: true });
const env = parseStatusEnv(status.stdout);
const apiUrl = env.API_URL;
const anonKey = env.ANON_KEY;
const serviceKey = env.SERVICE_ROLE_KEY;
if (!apiUrl || !anonKey || !serviceKey)
  fail('Impossible de lire « supabase status » (API_URL, ANON_KEY, SERVICE_ROLE_KEY).');

// ---------- 2. Comptes et données de démonstration ----------
const admin = async (method, path, body) => {
  const res = await fetch(`${apiUrl}${path}`, {
    method,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${text}`);
  return data;
};

say('Création des comptes de démonstration');
const listed = await admin('GET', '/auth/v1/admin/users?per_page=200');
const existing = new Map((listed.users ?? []).map((u) => [u.email, u.id]));
const ids = {};
for (const a of DEMO_ACCOUNTS) {
  ids[a.key] =
    existing.get(a.email) ??
    (
      await admin('POST', '/auth/v1/admin/users', {
        email: a.email,
        password: DEMO_PASSWORD,
        email_confirm: true,
      })
    ).id;
  await admin('PATCH', `/rest/v1/profiles?id=eq.${ids[a.key]}`, { first_name: a.first, last_name: a.last });
}
const fresh = !DEMO_ACCOUNTS.every((a) => existing.has(a.email));
if (fresh) {
  for (const a of DEMO_ACCOUNTS.filter((x) => x.role !== 'patient'))
    await admin('POST', '/rest/v1/rpc/admin_set_role', { p_user: ids[a.key], p_role: a.role });
  await admin('POST', '/rest/v1/rpc/admin_assign', { p_patient: ids.patient, p_professional: ids.doctor });
  await admin('POST', '/rest/v1/rpc/admin_assign', { p_patient: ids.patient, p_professional: ids.nurse });

  say('Ajout des données fictives (21 jours de suivi, un traitement, un rendez-vous, un proche)');
  const rows = demoRows(ids);
  const [rx] = await admin('POST', '/rest/v1/prescriptions', rows.prescription);
  await admin('POST', '/rest/v1/medication_intakes', rows.intakes(rx.id));
  await admin('POST', '/rest/v1/symptom_logs', rows.symptoms);
  await admin('POST', '/rest/v1/mood_logs', rows.moods);
  await admin('POST', '/rest/v1/appointments', rows.appointment);
  await admin('POST', '/rest/v1/nursing_notes', rows.note);
  await admin('POST', '/rest/v1/care_circle', rows.circle);
} else {
  console.log('  Comptes déjà présents (lancé avec --keep) : données conservées.');
}

// ---------- 3. Configuration de l'application ----------
const lan = lanAddress();
if (!lan) console.warn("  Adresse réseau introuvable : seul ce PC pourra ouvrir l'application.");
const phoneApi = apiUrlForPhone(apiUrl, lan);
writeFileSync('.env.local', envFile({ url: phoneApi, anonKey }));
say(`.env.local écrit (base : ${phoneApi})`);

// ---------- 4. Lancement ----------
const appUrl = `http://${lan ?? 'localhost'}:5173`;
const banner = async () => {
  console.log('\n────────────────────────────────────────────────────────────');
  console.log(`  Sur le téléphone (même réseau que ce PC), ouvrez : ${appUrl}`);
  try {
    const { default: QRCode } = await import('qrcode');
    console.log(await QRCode.toString(appUrl, { type: 'terminal', small: true }));
  } catch {
    // le code QR est facultatif
  }
  console.log(`  Mot de passe des comptes : ${DEMO_PASSWORD}`);
  for (const a of DEMO_ACCOUNTS) console.log(`    ${a.role.padEnd(8)} ${a.email}  (${a.first} ${a.last})`);
  console.log("  Pare-feu Windows : autorisez Node.js sur les réseaux privés si la page ne s'ouvre pas.");
  console.log('  Arrêt : Ctrl+C, puis « npx supabase stop » pour arrêter la base.');
  console.log('────────────────────────────────────────────────────────────\n');
};
await banner();
const vite = spawn('npx', ['vite', '--host', '0.0.0.0', '--port', '5173', '--strictPort'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
vite.on('exit', (code) => process.exit(code ?? 0));
