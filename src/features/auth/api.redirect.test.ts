// URL de redirection de « Mot de passe oublié » (#88) : l'application Android reçoit un lien vers elle-même.
const native = vi.hoisted(() => ({ value: false }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native.value } }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));

import { getResetPasswordRedirectUrl, getSignupRedirectUrl } from './api';

describe('getResetPasswordRedirectUrl()', () => {
  afterEach(() => {
    native.value = false;
    vi.unstubAllEnvs();
  });

  it("dans l'APK : lien vers l'application, même si VITE_SITE_URL est défini", () => {
    native.value = true;
    vi.stubEnv('VITE_SITE_URL', 'https://croncare.example');
    expect(getResetPasswordRedirectUrl()).toBe('tn.croncare.app://reset-password');
  });

  it('sur le web : VITE_SITE_URL si défini', () => {
    vi.stubEnv('VITE_SITE_URL', 'https://croncare.example/');
    expect(getResetPasswordRedirectUrl()).toBe('https://croncare.example/reset-password');
  });

  it("sur le web sans VITE_SITE_URL : l'origine de la page", () => {
    vi.stubEnv('VITE_SITE_URL', '');
    expect(getResetPasswordRedirectUrl()).toBe(`${window.location.origin}/reset-password`);
  });

  it('sur le web servi sous un chemin (GitHub Pages) : le chemin de base est gardé', () => {
    vi.stubEnv('VITE_SITE_URL', '');
    vi.stubEnv('BASE_URL', '/app_mobile/');
    expect(getResetPasswordRedirectUrl()).toBe(`${window.location.origin}/app_mobile/reset-password`);
  });
});

// Lien de confirmation de l'inscription : jamais la « Site URL » localhost, injoignable depuis un téléphone.
describe('getSignupRedirectUrl()', () => {
  afterEach(() => {
    native.value = false;
    vi.unstubAllEnvs();
  });

  it("dans l'APK : lien qui rouvre l'application", () => {
    native.value = true;
    vi.stubEnv('VITE_SITE_URL', 'https://croncare.example');
    expect(getSignupRedirectUrl()).toBe('tn.croncare.app://login');
  });

  it('sur le web : VITE_SITE_URL si défini', () => {
    vi.stubEnv('VITE_SITE_URL', 'https://croncare.example/');
    expect(getSignupRedirectUrl()).toBe('https://croncare.example/login');
  });

  it('sur le web servi sous app/ (Render) : le chemin de base est gardé', () => {
    vi.stubEnv('VITE_SITE_URL', '');
    vi.stubEnv('BASE_URL', '/app/');
    expect(getSignupRedirectUrl()).toBe(`${window.location.origin}/app/login`);
  });
});
