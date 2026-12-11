#!/usr/bin/env node
/**
 * Construit le site vitrine (ADR-0029) dans `dist-site/` :
 *   dist-site/            le site (copie de `site/`, liens et taille de l'APK renseignés)
 *   dist-site/app/        la version web de l'application (si VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY sont fournies)
 *   dist-site/assets/qr-*.svg  QR codes du fichier APK et de la version web
 *
 * Variables (toutes facultatives) :
 *   SITE_URL             adresse publique du site, ex. https://crohncare.onrender.com/ (Render fournit RENDER_EXTERNAL_URL)
 *   GITHUB_REPOSITORY    dépôt des APK publiés (défaut : oussemaghanmi/app_mobile)
 *   GITHUB_TOKEN         seulement pour éviter la limite de l'API GitHub en CI ; jamais nécessaire sur Render
 *   SITE_SKIP_APP=1      ne pas construire la version web (aperçu rapide du site)
 */
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync, copyFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist-site');
const repo = process.env.GITHUB_REPOSITORY || 'oussemaghanmi/app_mobile';
const FALLBACK_APK = {
  url: `https://github.com/${repo}/releases/download/apk-develop/croncare-develop-debug.apk`,
  bytes: '',
  version: 'apk-develop',
};

/** Adresse publique normalisée (avec « / » final), ou '' si inconnue. */
export function siteUrl(env = process.env) {
  const raw = (env.SITE_URL || env.RENDER_EXTERNAL_URL || '').trim();
  if (!/^https?:\/\//.test(raw)) return '';
  return raw.endsWith('/') ? raw : `${raw}/`;
}

/**
 * Choisit l'APK à proposer : la dernière version publiée (tag v*), sinon l'APK de `develop`.
 * `releases` est la réponse de l'API GitHub `GET /repos/{repo}/releases`.
 */
export function pickApk(releases) {
  if (!Array.isArray(releases)) return null;
  const withApk = (r) => (r.assets || []).find((a) => /\.apk$/.test(a.name));
  const stable = releases.find((r) => !r.draft && !r.prerelease && /^v\d/.test(r.tag_name) && withApk(r));
  const chosen = stable || releases.find((r) => r.tag_name === 'apk-develop' && withApk(r));
  if (!chosen) return null;
  const asset = withApk(chosen);
  return {
    url: asset.browser_download_url,
    bytes: String(asset.size || ''),
    version: `${chosen.tag_name} · ${(asset.updated_at || chosen.published_at || '').slice(0, 10)}`,
  };
}

/** Remplace les {{CLÉS}} du gabarit ; une clé inconnue est une erreur (pas de lien cassé en ligne). */
export function fill(template, values) {
  return template.replace(/\{\{([A-Z_]+)\}\}/g, (_, key) => {
    if (!(key in values)) throw new Error(`Valeur manquante pour {{${key}}}`);
    return values[key];
  });
}

async function fetchApk() {
  try {
    const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'croncare-site-build' };
    if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    const res = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=30`, { headers });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return pickApk(await res.json()) || FALLBACK_APK;
  } catch (error) {
    console.warn(`[site] APK : API GitHub indisponible (${error.message}), lien de develop utilisé.`);
    return FALLBACK_APK;
  }
}

async function qr(text, file) {
  const svg = await QRCode.toString(text, {
    type: 'svg',
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: '#2f3a33', light: '#fffdf9' },
  });
  writeFileSync(file, svg);
}

async function main() {
  const url = siteUrl();
  const base = url ? new URL(url).pathname : '/';
  const apk = await fetchApk();

  rmSync(out, { recursive: true, force: true });
  cpSync(join(root, 'site'), out, { recursive: true });

  const wantApp = process.env.SITE_SKIP_APP !== '1';
  const hasKeys = Boolean(process.env.VITE_SUPABASE_URL && process.env.VITE_SUPABASE_ANON_KEY);
  let appBuilt = false;
  if (wantApp && hasKeys) {
    const r = spawnSync('npx', ['vite', 'build', '--outDir', join(out, 'app'), '--emptyOutDir'], {
      cwd: root,
      stdio: 'inherit',
      env: { ...process.env, VITE_BASE_PATH: `${base}app/` },
    });
    if (r.status !== 0) process.exit(r.status ?? 1);
    // Liens directs vers une route de l'application (GitHub Pages ne connaît pas les routes).
    copyFileSync(join(out, 'app', 'index.html'), join(out, '404.html'));
    appBuilt = true;
  } else if (wantApp) {
    console.warn('[site] VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY absentes : version web non construite.');
  }

  await qr(apk.url, join(out, 'assets', 'qr-apk.svg'));
  if (url && appBuilt) await qr(`${url}app/`, join(out, 'assets', 'qr-web.svg'));

  let html = fill(readFileSync(join(out, 'index.html'), 'utf8'), {
    SITE_URL: url || './',
    APK_URL: apk.url,
    APK_BYTES: apk.bytes,
    APK_VERSION: apk.version,
  });
  if (!appBuilt)
    html = html.replace('<html lang="fr" dir="ltr">', '<html lang="fr" dir="ltr" data-webapp="off">');
  if (!url || !appBuilt) html = html.replace('data-qr="web"', 'data-qr="web" hidden');
  if (!url) html = html.replace(/\s*<link rel="canonical"[^>]*>/, '');
  writeFileSync(join(out, 'index.html'), html);

  if (!existsSync(join(out, 'assets', 'og.png'))) console.warn('[site] assets/og.png manquant.');
  console.log(
    `[site] dist-site prêt — adresse : ${url || '(inconnue)'} · APK : ${apk.version} · version web : ${appBuilt ? `${base}app/` : 'non'}`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
}
