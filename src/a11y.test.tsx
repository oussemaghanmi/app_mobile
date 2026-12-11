// Audit d'accessibilité automatisé (issue #40) : aucun écran principal ne doit présenter de violation
// axe de niveau « serious » ou « critical ». Les données sont simulées ; seule la structure est jugée.
import { render, screen, type RenderResult } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import { seriousViolations } from '@/test/axe';
import type { AsyncState } from '@/lib/useAsync';
import Login from '@/features/auth/components/Login';
import PatientHome from '@/features/home/components/PatientHome';
import MedicationsScreen from '@/features/medicaments/components/MedicationsScreen';
import JournalScreen from '@/features/journal/components/JournalScreen';
import CommunityScreen from '@/features/communaute/components/CommunityScreen';
import CrohnBotScreen from '@/features/crohnbot/components/CrohnBotScreen';
import SosScreen from '@/features/sos/components/SosScreen';
import CheckinScreen from '@/features/verification/components/CheckinScreen';
import ScanDeviceScreen from '@/features/appareils/components/ScanDeviceScreen';
import Settings from '@/features/settings/components/Settings';
import CircleScreen from '@/features/cercle/components/CircleScreen';
import ZonesScreen from '@/features/zones/components/ZonesScreen';
import PatientRecord from '@/features/professional/components/PatientRecord';
import ProDashboard from '@/features/professional/components/ProDashboard';
import ProAgenda from '@/features/professional/components/ProAgenda';
import TrackingScreen from '@/features/suivi/components/TrackingScreen';
import ExperimentsScreen from '@/features/miniexperiences/components/ExperimentsScreen';
import ExperimentDetail from '@/features/miniexperiences/components/ExperimentDetail';
import MeasurementsScreen from '@/features/mesures/components/MeasurementsScreen';
import AddDeviceWizard from '@/features/appareils/components/AddDeviceWizard';
import DevicesScreen from '@/features/appareils/components/DevicesScreen';
import VoiceScreen from '@/features/voix/components/VoiceScreen';
import TreatmentsScreen from '@/features/traitement/components/TreatmentsScreen';
import TreatmentDetail from '@/features/traitement/components/TreatmentDetail';

const now = new Date();
const iso = (hours: number) => new Date(now.getTime() + hours * 3_600_000).toISOString();
const ok = <T,>(data: T): AsyncState<T> => ({ data, loading: false, error: null, reload: vi.fn() });

const session = vi.hoisted(() => ({ loggedIn: true, role: 'patient' as 'patient' | 'doctor' | 'nurse' }));
const profile = () => ({
  id: session.role === 'patient' ? 'p1' : 'd1',
  role: session.role,
  first_name: session.role === 'patient' ? 'Amina' : 'Karim',
  last_name: 'B',
  language: 'fr',
  notif_meds: true,
  notif_community: false,
  notif_tips: true,
  created_at: iso(-100),
});

vi.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({
    session: session.loggedIn ? { user: { id: 'p1' } } : null,
    profile: session.loggedIn ? profile() : null,
    loading: false,
    refreshProfile: vi.fn(),
    signOut: vi.fn(),
  }),
}));
vi.mock('@/features/auth/api', () => ({ signIn: vi.fn() }));
vi.mock('@/components/PatientLayout', () => ({ usePatientContext: () => ({ intakesReady: true }) }));
vi.mock('@/features/rappels/notifications', () => ({
  checkPermission: () => Promise.resolve('granted'),
  remindersSupported: () => false,
  requestPermission: () => Promise.resolve('granted'),
  cancelReminder: () => Promise.resolve(),
}));

vi.mock('@/features/home/hooks', () => ({
  usePatientHome: () => ({
    mood: 4,
    saveMood: vi.fn(),
    intakes: [
      {
        id: 'i1',
        status: 'taken',
        scheduled_at: iso(-4),
        prescriptions: { medication: 'Mésalazine', dosage: '1 g' },
      },
      {
        id: 'i2',
        status: 'pending',
        scheduled_at: iso(2),
        prescriptions: { medication: 'Azathioprine', dosage: '50 mg' },
      },
    ],
    adherence: 86,
    tip: 'Buvez régulièrement dans la journée.',
    markTaken: vi.fn(),
  }),
}));

const intake = (id: string, hours: number, status: 'taken' | 'pending') => ({
  id,
  scheduled_at: iso(hours),
  taken_at: status === 'taken' ? iso(hours) : null,
  status,
  prescription_id: 'rx1',
  prescriptions: { medication: 'Azathioprine', dosage: '50 mg', missed_dose_note: 'Appeler le cabinet.' },
});
vi.mock('@/features/medicaments/hooks', () => ({
  useMedications: () => ({
    prescriptions: ok([
      {
        id: 'rx1',
        patient_id: 'p1',
        prescribed_by: 'd1',
        medication: 'Azathioprine',
        dosage: '50 mg',
        times_of_day: ['08:00', '20:00'],
        start_date: '2026-11-01',
        end_date: null,
        active: true,
        created_at: iso(-500),
        missed_dose_note: 'Appeler le cabinet.',
      },
    ]),
    today: ok([intake('t1', -3, 'taken'), intake('t2', 3, 'pending')]),
    history: ok([intake('h1', -27, 'taken'), intake('t1', -3, 'taken')]),
    adherence: ok(86),
    markTaken: vi.fn(),
  }),
}));

vi.mock('@/features/journal/hooks', () => ({
  useSymptomLogs: () =>
    ok([
      {
        id: 's1',
        patient_id: 'p1',
        logged_at: iso(-20),
        pain_level: 3,
        stools_per_day: 2,
        on_period: true,
        notes: 'Fatigue le soir',
      },
    ]),
  usePrivateEntries: () => ok([]),
}));
vi.mock('@/features/journal/api', () => ({
  addSymptomLog: vi.fn(),
  deleteSymptomLog: vi.fn(),
  addPrivateEntry: vi.fn(),
  deletePrivateEntry: vi.fn(),
}));

vi.mock('@/features/communaute/hooks', () => ({
  useMyPseudonym: () => ok('Jasmin'),
  usePosts: () =>
    ok([
      {
        id: 'post1',
        author_id: 'other',
        content: 'La marche du matin m’aide beaucoup.',
        hidden: false,
        created_at: iso(-30),
        author: { pseudonym: 'Olivier' },
        community_comments: [{ count: 0 }],
      },
    ]),
  useComments: () => ok([]),
}));
vi.mock('@/features/communaute/api', () => ({
  createPost: vi.fn(),
  createPseudonym: vi.fn(),
  deletePost: vi.fn(),
  deleteComment: vi.fn(),
  createComment: vi.fn(),
  report: vi.fn(),
}));

vi.mock('@/features/crohnbot/api', () => ({ askCrohnBot: vi.fn() }));

vi.mock('@/features/miniexperiences/api', () => {
  const exp = {
    id: 'e1',
    habit: 'daily_walk',
    outcome: 'pain',
    startDate: '2026-11-20',
    periodDays: 7,
    washoutDays: 1,
    schedule: ['A', 'B', 'B', 'A'],
    status: 'active',
  };
  return {
    listExperiments: () => Promise.resolve([exp]),
    getExperiment: () => Promise.resolve(exp),
    experimentResult: () =>
      Promise.resolve({
        nWith: 12,
        nWithout: 11,
        meanWith: 2.5,
        meanWithout: 5.25,
        probBetter: 0.991,
        autocorrelation: 0.3,
        verdict: 'likely_better',
      }),
  };
});
vi.mock('@/features/suivi/habitHooks', () => ({
  useHabitChanges: () => [
    {
      variable: 'pain',
      direction: 'higher',
      score: 3,
      recentMedian: 6,
      referenceMedian: 3,
      recentDays: 5,
      referenceDays: 20,
    },
    {
      variable: 'adherence',
      direction: 'lower',
      score: -3,
      recentMedian: 0.5,
      referenceMedian: 1,
      recentDays: 5,
      referenceDays: 20,
    },
  ],
}));
vi.mock('@/features/mesures/api', () => ({
  listMeasurementsSince: () =>
    Promise.resolve([
      {
        id: 'h1',
        kind: 'heart_rate',
        value1: 72,
        value2: null,
        unit: 'bpm',
        measuredAt: new Date(Date.now() - 86400_000).toISOString(),
        source: 'manual',
      },
      {
        id: 'h2',
        kind: 'blood_pressure',
        value1: 120,
        value2: 80,
        unit: 'mmHg',
        measuredAt: new Date(Date.now() - 2 * 86400_000).toISOString(),
        source: 'ble',
      },
    ]),
  listTypes: () =>
    Promise.resolve([
      { code: 'heart_rate', valueCount: 1, units: ['bpm'], label: null, custom: false },
      { code: 'blood_pressure', valueCount: 2, units: ['mmHg'], label: null, custom: false },
      { code: 'blood_glucose', valueCount: 1, units: ['mg/dL', 'mmol/L'], label: null, custom: false },
    ]),
  listMeasurements: () =>
    Promise.resolve([
      {
        id: 'm1',
        kind: 'blood_pressure',
        value1: 120,
        value2: 80,
        unit: 'mmHg',
        measuredAt: '2026-11-29T10:00:00Z',
        source: 'manual',
      },
      {
        id: 'm2',
        kind: 'blood_glucose',
        value1: 5.6,
        value2: null,
        unit: 'mmol/L',
        measuredAt: '2026-11-28T08:00:00Z',
        source: 'health_connect',
      },
    ]),
  addMeasurement: () => Promise.resolve(),
  deleteMeasurement: () => Promise.resolve(),
}));
vi.mock('@/features/suivi/hooks', () => ({
  useTracking: () => ({
    days: ['2026-11-22', '2026-11-23', '2026-11-24'],
    symptoms: ok([{ logged_at: iso(-30), pain_level: 3, stools_per_day: 2 }]),
    moods: ok([{ day: iso(-24).slice(0, 10), mood: 4 }]),
    intakes: ok([{ status: 'taken', scheduled_at: iso(-5) }]),
  }),
}));

vi.mock('@/features/zones/api', () => ({
  listZones: () =>
    Promise.resolve([
      {
        id: 'z1',
        patientId: 'p1',
        name: 'Domicile',
        radiusM: 200,
        status: 'active',
        createdBy: 'p1',
        createdAt: '2026-11-30T10:00:00Z',
      },
      {
        id: 'z2',
        patientId: 'p1',
        name: 'Parc',
        radiusM: 300,
        status: 'proposed',
        createdBy: 's1',
        createdAt: '2026-11-30T11:00:00Z',
      },
    ]),
  listCirclePeople: () => Promise.resolve({ s1: 'Sami B' }),
}));
vi.mock('@/features/surveillance/monitor', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/surveillance/monitor')>()),
  refreshMonitoredZones: () => Promise.resolve(),
}));
vi.mock('@/features/cercle/api', () => ({
  listCircle: () =>
    Promise.resolve([
      {
        circleId: 'c1',
        iAmPatient: true,
        firstName: 'Sami',
        lastName: 'B',
        status: 'accepted',
        receivesAlerts: true,
      },
      {
        circleId: 'c2',
        iAmPatient: false,
        firstName: 'Leila',
        lastName: 'T',
        status: 'accepted',
        receivesAlerts: true,
      },
    ]),
  listPendingInvitations: () =>
    Promise.resolve([{ id: 'i1', receivesAlerts: true, expiresAt: '2026-12-01T10:00:00Z' }]),
}));
vi.mock('@/features/settings/api', () => ({
  updateProfile: vi.fn(),
  exportMyData: vi.fn(),
  deleteJournals: vi.fn(),
  deleteMyAccount: vi.fn(),
}));

vi.mock('@/features/appareils/hooks', () => ({
  useImportedCounts: () => ({
    data: { health_connect: 12, health_kit: 0, ble: 0, screen_scan: 0, file_import: 0, cloud_vendor: 0 },
    loading: false,
    error: null,
    reload: () => {},
  }),
  useDevices: () => ({
    data: [{ id: 'd1', displayName: 'Tensiomètre du salon', connection: 'manual', lastSyncAt: null }],
    loading: false,
    error: null,
    reload: () => {},
  }),
}));
vi.mock('@/features/traitement/hooks', () => {
  const treatment = (over: Record<string, unknown>) => ({
    key: 'rx1',
    prescriptionId: 'rx1',
    version: null,
    medication: 'Évaluamol',
    dosage: '2 comprimés',
    timesOfDay: ['08:00:00', '20:00:00'],
    startDate: '2026-11-01',
    endDate: null,
    kind: 'current',
    validFrom: null,
    ...over,
  });
  const lists = {
    current: [treatment({})],
    past: [
      treatment({
        key: 'rx1.v1',
        version: 1,
        kind: 'older',
        dosage: '1 comprimé',
        validFrom: '2026-10-01T09:00:00Z',
      }),
    ],
  };
  return {
    useTreatments: () => ({ data: lists, loading: false, error: null, reload: () => {} }),
    useNoticeAvailability: () => ({
      data: { rx1: true, 'rx1.v1': false },
      loading: false,
      error: null,
      reload: () => {},
    }),
  };
});
vi.mock('@/features/traitement/api', () => ({
  askExplanation: () =>
    Promise.resolve({
      kind: 'answer',
      points: [
        {
          passage_id: 'a',
          section: 'Comment prendre',
          quote: "Avalez le comprimé de 25 mg avec un verre d'eau",
          explanation: 'Prenez Évaluamol avec un verre d’eau.',
        },
      ],
      displayName: 'Évaluamol',
      oldDate: null,
      notice: {
        title: 'Évaluamol — notice',
        version: 2,
        documentDate: '2024-01-01',
        isExact: false,
        source: 'Démonstration',
        sourceUrl: null,
        validatedBy: 'Pharmacien·ne de démonstration',
        validatedAt: '2024-01-05T10:00:00Z',
      },
      remaining: 5,
    }),
}));
const consent = vi.hoisted(() => ({ day_extraction: false, treatment_explanation: false }));
vi.mock('@/features/consentements/hooks', () => ({
  useFeatureConsent: (_id: string | undefined, feature: 'day_extraction' | 'treatment_explanation') => ({
    enabled: consent[feature],
    ready: true,
    error: false,
    set: () => Promise.resolve(),
  }),
}));
vi.mock('@/features/voix/hooks', () => ({
  useTodayIntakes: () => ({
    data: [{ id: 'i-matin', medication: 'Exemplium', time: '08:00' }],
    loading: false,
    error: null,
    reload: () => {},
  }),
}));
vi.mock('@/features/voix/api', () => ({
  executeOp: vi.fn(() => Promise.resolve()),
  extractDay: vi.fn(() =>
    Promise.resolve({
      kind: 'proposal',
      remaining: 5,
      fields: {
        pain: { value: 5, evidence: 'douleur 5' },
        intakes: [{ intake_id: 'i-matin', status: 'taken', evidence: 'celui du matin' }],
      },
    }),
  ),
}));
vi.mock('@/features/professional/hooks', () => ({
  useOpenAlerts: () =>
    ok([
      {
        id: 'e1',
        kind: 'zone_exit',
        createdAt: iso(-1),
        zoneName: 'Domicile',
        ackedByMe: false,
        lastPosition: null,
      },
    ]),
  usePanel: () =>
    ok({
      patients: [
        { id: 'p1', first_name: 'Amina', last_name: 'B' },
        { id: 'p2', first_name: 'Béchir', last_name: 'T' },
      ],
      data: {
        symptoms: [{ patient_id: 'p1', logged_at: iso(-3), pain_level: 9, stools_per_day: 4 }],
        moods: [{ patient_id: 'p2', day: iso(-24).slice(0, 10), mood: 4 }],
        intakes: [{ patient_id: 'p2', scheduled_at: iso(-5), status: 'taken' }],
        events: [{ id: 'e1', patient_id: 'p1', kind: 'zone_exit', created_at: iso(-1) }],
        zones: [{ patient_id: 'p2', status: 'active' }],
        appointments: [{ patient_id: 'p2', starts_at: iso(48) }],
        notes: [{ patient_id: 'p1', created_at: iso(-30) }],
      },
    }),
  useAgenda: () =>
    ok([
      {
        id: 'a1',
        patient_id: 'p1',
        professional_id: 'd1',
        starts_at: iso(72),
        duration_minutes: 30,
        location: 'Hôpital La Rabta',
        notes: null,
        created_at: iso(-10),
        patient: { id: 'p1', first_name: 'Amina', last_name: 'B' },
      },
    ]),
  usePatientRecord: () => ({
    patient: ok({ id: 'p1', first_name: 'Amina', last_name: 'B' }),
    moods: ok([{ day: iso(-24).slice(0, 10), mood: 3 }]),
    symptoms: ok([
      {
        id: 's1',
        patient_id: 'p1',
        logged_at: iso(-20),
        pain_level: 3,
        stools_per_day: 2,
        on_period: false,
        notes: null,
      },
    ]),
    intakes: ok([intake('h1', -27, 'taken')]),
    prescriptions: ok([
      {
        id: 'rx1',
        patient_id: 'p1',
        prescribed_by: 'd1',
        medication: 'Azathioprine',
        dosage: '50 mg',
        times_of_day: ['08:00'],
        start_date: '2026-11-01',
        end_date: null,
        active: true,
        created_at: iso(-500),
        missed_dose_note: 'Appeler le cabinet.',
        author: { first_name: 'Karim', last_name: 'B' },
      },
    ]),
    notes: ok([]),
    appointments: ok([
      {
        id: 'a1',
        patient_id: 'p1',
        professional_id: 'd1',
        starts_at: iso(72),
        duration_minutes: 30,
        location: 'Hôpital La Rabta',
        notes: null,
        created_at: iso(-10),
      },
    ]),
  }),
}));
vi.mock('@/features/professional/api', () => ({
  createAppointment: vi.fn(),
  deleteAppointment: vi.fn(),
  setPrescriptionActive: vi.fn(),
  createPrescription: vi.fn(),
  updatePrescription: vi.fn(),
  createNursingNote: vi.fn(),
  ackAlert: vi.fn(),
  proposeMedication: vi.fn(() => Promise.resolve('cand-1')),
  suggestMedications: vi.fn(() =>
    Promise.resolve([
      { id: 'g1', latinName: 'Exemplium', activeIngredient: 'exempline', validated: true },
      { id: 'g2', latinName: 'Exemplar', activeIngredient: null, validated: false },
    ]),
  ),
}));

const inRouter = (ui: ReactNode, path = '/', route = '/'): RenderResult =>
  render(
    <MemoryRouter initialEntries={[route]}>
      <Routes>
        <Route path={path} element={ui} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  session.loggedIn = true;
  session.role = 'patient';
});

describe('Accessibilité (axe) des écrans principaux : aucune violation sérieuse ou critique', () => {
  it('Connexion', async () => {
    session.loggedIn = false;
    const { container } = inRouter(<Login />);
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('Accueil patient', async () => {
    const { container } = inRouter(<PatientHome />);
    await screen.findByRole('heading', { level: 1 });
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('Médicaments', async () => {
    const { container } = inRouter(<MedicationsScreen />);
    await screen.findByRole('heading', { level: 1 });
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('Médicaments (note du médecin dépliée sur une prise, puis onglet Mon traitement)', async () => {
    const { container } = inRouter(<MedicationsScreen />);
    await userEvent.click(
      await screen.findByRole('button', { name: /Voir la note de mon médecin pour Azathioprine/ }),
    );
    expect(screen.getByRole('region', { name: 'Note de votre médecin' })).toHaveTextContent(
      'Appeler le cabinet.',
    );
    expect(await seriousViolations(container)).toEqual([]);
    await userEvent.click(screen.getByRole('tab', { name: 'Mon traitement' }));
    expect(await screen.findByText('Note de votre médecin')).toBeInTheDocument();
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('Journal', async () => {
    const { container } = inRouter(<JournalScreen />);
    await screen.findByRole('heading', { level: 1 });
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('Communauté', async () => {
    const { container } = inRouter(<CommunityScreen />);
    await screen.findByRole('heading', { level: 1 });
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('Assistant CrohnBot', async () => {
    const { container } = inRouter(<CrohnBotScreen />);
    await screen.findByRole('heading', { level: 1 });
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('SOS', async () => {
    const { container } = inRouter(<SosScreen />);
    await screen.findByRole('heading', { level: 1 });
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('Allez-vous bien ?', async () => {
    const { container } = inRouter(<CheckinScreen />);
    await screen.findByRole('heading', { level: 1 });
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('Ajouter un appareil', async () => {
    const { container } = inRouter(<ScanDeviceScreen />);
    await screen.findByRole('heading', { level: 1 });
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('Zones de sécurité', async () => {
    const { container } = inRouter(<ZonesScreen />);
    await screen.findByText('Domicile');
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('Cercle de soins', async () => {
    const { container } = inRouter(<CircleScreen />);
    await screen.findByText('Sami B');
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('Paramètres', async () => {
    const { container } = inRouter(<Settings />);
    await screen.findByRole('heading', { level: 1 });
    expect(await seriousViolations(container)).toEqual([]);
    // La langue active est annoncée aux lecteurs d'écran, pas seulement mise en gras.
    expect(screen.getByRole('button', { name: 'Français' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('Ajouter un appareil (choix du moyen, aide dépliée)', async () => {
    const { container } = inRouter(<AddDeviceWizard />);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Je ne sais pas comment connecter mon appareil' }),
    );
    expect(screen.getByRole('region', { name: 'Comment choisir ?' })).toBeInTheDocument();
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('Ajouter un appareil (saisie à la main avec type personnalisé, erreurs affichées)', async () => {
    const { container } = inRouter(<AddDeviceWizard />);
    await userEvent.click(await screen.findByRole('button', { name: /à la main/ }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Mon appareil mesure autre chose' }));
    await userEvent.click(screen.getByRole('button', { name: "Ajouter l'appareil" }));
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('Mes mini-expériences (liste, formulaire ouvert)', async () => {
    const { container } = inRouter(<ExperimentsScreen />);
    await screen.findByRole('link', { name: /Marche quotidienne/ });
    await userEvent.click(screen.getByRole('button', { name: 'Nouvelle mini-expérience' }));
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('Détail d’une mini-expérience (résultat, explication dépliée)', async () => {
    const { container } = inRouter(
      <ExperimentDetail />,
      '/patient/experiments/:id',
      '/patient/experiments/e1',
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Pourquoi je vois ça ?' }));
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('Mes traitements (en cours et anciens, fonction éteinte)', async () => {
    consent.treatment_explanation = false;
    const { container } = inRouter(<TreatmentsScreen />);
    await screen.findByRole('region', { name: 'Anciens traitements' });
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('Détail d’un traitement (réponse avec citation, explication dépliée)', async () => {
    consent.treatment_explanation = true;
    const { container } = inRouter(<TreatmentDetail />, '/patient/treatments/:id', '/patient/treatments/rx1');
    await userEvent.click(await screen.findByRole('button', { name: 'À quoi sert ce médicament ?' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Pourquoi je vois ça ?' }));
    expect(screen.getByRole('region', { name: 'Pourquoi je vois ça ?' })).toBeInTheDocument();
    expect(await seriousViolations(container)).toEqual([]);
    consent.treatment_explanation = false;
  });

  it('Mes mesures de santé (tension choisie, erreurs de saisie affichées)', async () => {
    const { container } = inRouter(<MeasurementsScreen />);
    await screen.findByRole('list', { name: 'Mesures récentes' });
    await userEvent.click(screen.getByRole('radio', { name: 'Tension artérielle' }));
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('Mon suivi (avec la carte « Vos 5 derniers jours », explication dépliée)', async () => {
    const { container } = inRouter(<TrackingScreen />);
    await screen.findByRole('heading', { level: 1 });
    await userEvent.click(screen.getByRole('button', { name: 'Pourquoi je vois ça ?' }));
    expect(screen.getByRole('region', { name: 'Pourquoi je vois ça ?' })).toBeInTheDocument();
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('Fiche patient (médecin)', async () => {
    session.role = 'doctor';
    const { container } = inRouter(<PatientRecord />, '/doctor/patients/:id', '/doctor/patients/p1');
    await screen.findByRole('heading', { level: 1 });
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('Fiche patient (médecin) : formulaire de prescription avec la note ouverte', async () => {
    session.role = 'doctor';
    const { container } = inRouter(
      <PatientRecord />,
      '/doctor/patients/:id',
      '/doctor/patients/p1?tab=treatment',
    );
    await screen.findByRole('heading', { level: 1 });
    await userEvent.click(screen.getByRole('button', { name: 'Modifier' }));
    expect(screen.getByLabelText(/Que faire si le patient oublie une prise/)).toHaveValue(
      'Appeler le cabinet.',
    );
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('Fiche patient (médecin) : onglet Sécurité (alerte en cours, zones)', async () => {
    session.role = 'doctor';
    const { container } = inRouter(
      <PatientRecord />,
      '/doctor/patients/:id',
      '/doctor/patients/p1?tab=safety',
    );
    await screen.findByRole('heading', { name: 'Alertes en cours' });
    expect(screen.getByRole('button', { name: 'Je prends en compte' })).toBeInTheDocument();
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('Tableau de bord infirmier (statistiques, sécurité, liste triée)', async () => {
    session.role = 'nurse';
    const { container } = inRouter(<ProDashboard />, '/nurse', '/nurse');
    await screen.findByRole('heading', { name: 'Sécurité et zones' });
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('Agenda du soignant', async () => {
    session.role = 'doctor';
    const { container } = inRouter(<ProAgenda />, '/doctor/agenda', '/doctor/agenda');
    await screen.findByRole('heading', { level: 1, name: 'Agenda' });
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('Mes appareils (web : message, mesures importées, confirmation de suppression ouverte)', async () => {
    const { container } = inRouter(<DevicesScreen supported={false} platform="web" />);
    await screen.findByRole('region', { name: 'Mesures importées' });
    await userEvent.click(
      screen.getByRole('button', { name: 'Supprimer les mesures importées : Health Connect' }),
    );
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('Fiche patient (médecin) : champ « Médicament » avec la liste de suggestions ouverte', async () => {
    session.role = 'doctor';
    const { container } = inRouter(
      <PatientRecord />,
      '/doctor/patients/:id',
      '/doctor/patients/p1?tab=treatment',
    );
    await screen.findByRole('heading', { level: 1 });
    await userEvent.click(screen.getByRole('button', { name: 'Modifier' }));
    const box = screen.getByRole('combobox', { name: 'Médicament' });
    await userEvent.type(box, 'ex');
    await screen.findByRole('option', { name: /Exemplium/ }, { timeout: 3000 });
    await userEvent.keyboard('{ArrowDown}');
    expect(box).toHaveAttribute('aria-expanded', 'true');
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('Dites votre journée (consentement)', async () => {
    consent.day_extraction = false;
    const { container } = inRouter(<VoiceScreen />);
    await screen.findByRole('region', { name: 'Avant de commencer' });
    expect(await seriousViolations(container)).toEqual([]);
  });

  it('Dites votre journée (proposition à vérifier, explication dépliée)', async () => {
    consent.day_extraction = true;
    const { container } = inRouter(<VoiceScreen />);
    await userEvent.type(
      await screen.findByLabelText('Votre journée en une phrase'),
      'douleur 5, pris celui du matin',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Proposer une saisie' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Pourquoi je vois ça ?' }));
    expect(screen.getByRole('region', { name: 'Pourquoi je vois ça ?' })).toBeInTheDocument();
    expect(await seriousViolations(container)).toEqual([]);
    consent.day_extraction = false;
  });
});
