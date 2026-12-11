import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fill, pickApk, siteUrl } from './build-site.mjs';
import { loadDict, pageKeys, siteProblems } from './check-site.mjs';

const asset = (name, size = 6_500_000) => ({
  name,
  size,
  updated_at: '2026-12-10T00:00:36Z',
  browser_download_url: `https://example.test/${name}`,
});

describe('pickApk', () => {
  it('préfère la dernière version publiée à l’APK de develop', () => {
    const apk = pickApk([
      { tag_name: 'apk-develop', prerelease: true, assets: [asset('croncare-develop-debug.apk')] },
      {
        tag_name: 'v0.1.0',
        prerelease: false,
        draft: false,
        assets: [asset('croncare-v0.1.0-debug.apk', 7_000_000)],
      },
    ]);
    expect(apk).toEqual({
      url: 'https://example.test/croncare-v0.1.0-debug.apk',
      bytes: '7000000',
      version: 'v0.1.0 · 2026-12-10',
    });
  });

  it('se rabat sur develop sans version publiée, et ignore les versions sans APK', () => {
    const apk = pickApk([
      { tag_name: 'v0.2.0', prerelease: false, assets: [asset('notes.txt')] },
      { tag_name: 'apk-develop', prerelease: true, assets: [asset('croncare-develop-debug.apk')] },
    ]);
    expect(apk?.url).toBe('https://example.test/croncare-develop-debug.apk');
  });

  it('renvoie null pour une réponse inattendue', () => {
    expect(pickApk({ message: 'rate limit' })).toBeNull();
    expect(pickApk([])).toBeNull();
  });
});

describe('siteUrl', () => {
  it('normalise l’adresse et refuse ce qui n’est pas une URL http(s)', () => {
    expect(siteUrl({ RENDER_EXTERNAL_URL: 'https://crohncare.onrender.com' })).toBe(
      'https://crohncare.onrender.com/',
    );
    expect(siteUrl({ SITE_URL: 'https://x.github.io/app_mobile/', RENDER_EXTERNAL_URL: 'https://y' })).toBe(
      'https://x.github.io/app_mobile/',
    );
    expect(siteUrl({ SITE_URL: 'javascript:alert(1)' })).toBe('');
    expect(siteUrl({})).toBe('');
  });
});

describe('fill', () => {
  it('remplace les clés et refuse une clé oubliée', () => {
    expect(fill('<a href="{{APK_URL}}">', { APK_URL: 'u' })).toBe('<a href="u">');
    expect(() => fill('{{AUTRE}}', {})).toThrow(/AUTRE/);
  });
});

describe('traductions du site', () => {
  const html = readFileSync(join(process.cwd(), 'site', 'index.html'), 'utf8');
  const dict = loadDict(readFileSync(join(process.cwd(), 'site', 'i18n.js'), 'utf8'));

  it('la page et les traductions ar/en ont les mêmes clés', () => {
    expect(siteProblems(html, dict)).toEqual([]);
  });

  it('signale une clé manquante ou vide', () => {
    expect(
      siteProblems('<p data-i18n="a">x</p><img data-i18n-attr="alt:b">', {
        fr: {},
        ar: { a: ' ' },
        en: { a: 'A', b: 'B' },
      }),
    ).toEqual(['ar : clé manquante « b »', 'ar : valeur vide pour « a »']);
    expect([...pageKeys('<b data-i18n-attr="aria-label:x;alt:y">')]).toEqual(['x', 'y']);
  });

  it('les gabarits de la page sont tous connus du build', () => {
    const keys = [...html.matchAll(/\{\{([A-Z_]+)\}\}/g)].map((m) => m[1]);
    expect(new Set(keys)).toEqual(new Set(['SITE_URL', 'APK_URL', 'APK_BYTES', 'APK_VERSION']));
  });
});
