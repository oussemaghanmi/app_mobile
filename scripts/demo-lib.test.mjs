import { describe, expect, it } from 'vitest';
import { apiUrlForPhone, DEMO_ACCOUNTS, demoRows, envFile, lanAddress, parseStatusEnv } from './demo-lib.mjs';

describe('démonstration locale', () => {
  it('lit la sortie de « supabase status -o env »', () => {
    expect(
      parseStatusEnv('API_URL="http://127.0.0.1:54321"\nANON_KEY="abc"\r\nSERVICE_ROLE_KEY=def\n'),
    ).toEqual({
      API_URL: 'http://127.0.0.1:54321',
      ANON_KEY: 'abc',
      SERVICE_ROLE_KEY: 'def',
    });
  });

  it("choisit l'adresse du réseau local plutôt que celle de Docker", () => {
    const ifs = {
      lo: [{ family: 'IPv4', address: '127.0.0.1', internal: true }],
      docker0: [{ family: 'IPv4', address: '172.17.0.1', internal: false }],
      'Wi-Fi': [{ family: 'IPv4', address: '192.168.43.20', internal: false }],
    };
    expect(lanAddress(ifs)).toBe('192.168.43.20');
    expect(lanAddress({ lo: ifs.lo })).toBeNull();
  });

  it("remplace l'hôte local de l'API par l'adresse joignable par le téléphone", () => {
    expect(apiUrlForPhone('http://127.0.0.1:54321', '192.168.43.20')).toBe('http://192.168.43.20:54321');
    expect(apiUrlForPhone('http://127.0.0.1:54321', null)).toBe('http://127.0.0.1:54321');
  });

  it('écrit un .env.local sans jamais la clé service_role', () => {
    const text = envFile({ url: 'http://192.168.43.20:54321', anonKey: 'anon' });
    expect(text).toContain('VITE_SUPABASE_URL=http://192.168.43.20:54321');
    expect(text).not.toMatch(/SERVICE_ROLE_KEY=/);
  });

  it('données fictives cohérentes et déterministes', () => {
    const ids = Object.fromEntries(DEMO_ACCOUNTS.map((a) => [a.key, `${a.key}-id`]));
    const rows = demoRows(ids, new Date(2026, 10, 29, 15, 0));
    expect(rows.symptoms).toHaveLength(21);
    expect(rows.moods).toHaveLength(21);
    expect(new Set(rows.moods.map((m) => m.day)).size).toBe(21);
    const intakes = rows.intakes('rx-1');
    expect(intakes).toHaveLength(28);
    expect(
      intakes.filter(
        (i) => i.status === 'pending' && new Date(i.scheduled_at) > new Date(2026, 10, 29, 15, 0),
      ),
    ).toHaveLength(1);
    expect(rows.circle).toEqual({
      patient_id: 'patient-id',
      member_id: 'relative-id',
      receives_alerts: true,
    });
  });

  it('partage de connexion iPhone : préféré aux cartes virtuelles VirtualBox, Hyper-V et WSL', () => {
    const ifs = {
      'VirtualBox Host-Only Network': [{ family: 'IPv4', address: '192.168.56.1', internal: false }],
      'vEthernet (WSL)': [{ family: 'IPv4', address: '172.29.16.1', internal: false }],
      'Ethernet 3': [{ family: 'IPv4', address: '172.20.10.3', internal: false }],
    };
    expect(lanAddress(ifs)).toBe('172.20.10.3');
  });

  it("sans partage iPhone : le Wi-Fi domestique plutôt qu'un VPN", () => {
    const ifs = {
      Tailscale: [{ family: 'IPv4', address: '100.101.102.103', internal: false }],
      'Wi-Fi': [{ family: 4, address: '10.0.0.12', internal: false }],
    };
    expect(lanAddress(ifs)).toBe('10.0.0.12');
  });
});
