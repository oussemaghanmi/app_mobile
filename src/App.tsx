import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useRecoveryDeepLink } from '@/features/auth/useRecoveryDeepLink';
import { usePushBootstrap } from '@/features/alertes/usePushBootstrap';
import { useZoneMonitorBootstrap } from '@/features/surveillance/useZoneMonitorBootstrap';
import { useFollowUpActions } from '@/features/rappels/hooks';
import { useHealthImportBootstrap } from '@/features/mesures/useHealthImportBootstrap';
import { useVoiceQueue } from '@/features/voix/useVoiceQueue';
import { useCheckinActions } from '@/features/verification/useCheckinActions';
import { useTranslation } from 'react-i18next';
import { RequireRole } from '@/features/auth/components/RequireRole';
import { useAuth } from '@/features/auth/AuthProvider';
import { homePathFor } from '@/features/auth/permissions';
import PatientLayout from '@/components/PatientLayout';
import { RequireAdmin } from '@/features/admin/components/RequireAdmin';

// Chargement différé des écrans par espace et par écran
const Login = lazy(() => import('@/features/auth/components/Login'));
const SignUp = lazy(() => import('@/features/auth/components/SignUp'));
const ForgotPassword = lazy(() => import('@/features/auth/components/ForgotPassword'));
const ResetPassword = lazy(() => import('@/features/auth/components/ResetPassword'));
const PatientHome = lazy(() => import('@/features/home/components/PatientHome'));
const DiseaseScreen = lazy(() => import('@/features/maladie/components/DiseaseScreen'));
const MedicationsScreen = lazy(() => import('@/features/medicaments/components/MedicationsScreen'));
const NutritionScreen = lazy(() => import('@/features/alimentation/components/NutritionScreen'));
const TipsScreen = lazy(() => import('@/features/conseils/components/TipsScreen'));
const CommunityScreen = lazy(() => import('@/features/communaute/components/CommunityScreen'));
const JournalScreen = lazy(() => import('@/features/journal/components/JournalScreen'));
const TrackingScreen = lazy(() => import('@/features/suivi/components/TrackingScreen'));
const SosScreen = lazy(() => import('@/features/sos/components/SosScreen'));
const CheckinScreen = lazy(() => import('@/features/verification/components/CheckinScreen'));
const AddDeviceWizard = lazy(() => import('@/features/appareils/components/AddDeviceWizard'));
const ScanDeviceScreen = lazy(() => import('@/features/appareils/components/ScanDeviceScreen'));
const CalendarScreen = lazy(() => import('@/features/calendrier/components/CalendarScreen'));
const CrohnBotScreen = lazy(() => import('@/features/crohnbot/components/CrohnBotScreen'));
const Settings = lazy(() => import('@/features/settings/components/Settings'));
const ExperimentsScreen = lazy(() => import('@/features/miniexperiences/components/ExperimentsScreen'));
const ExperimentDetail = lazy(() => import('@/features/miniexperiences/components/ExperimentDetail'));
const DevicesScreen = lazy(() => import('@/features/appareils/components/DevicesScreen'));
const VoiceScreen = lazy(() => import('@/features/voix/components/VoiceScreen'));
const MeasurementsScreen = lazy(() => import('@/features/mesures/components/MeasurementsScreen'));
const TreatmentsScreen = lazy(() => import('@/features/traitement/components/TreatmentsScreen'));
const TreatmentDetail = lazy(() => import('@/features/traitement/components/TreatmentDetail'));
const CircleScreen = lazy(() => import('@/features/cercle/components/CircleScreen'));
const ZonesScreen = lazy(() => import('@/features/zones/components/ZonesScreen'));
const ZoneProposalScreen = lazy(() => import('@/features/zones/components/ZoneProposalScreen'));
const ProDashboard = lazy(() => import('@/features/professional/components/ProDashboard'));
const ProLayout = lazy(() => import('@/features/professional/components/ProLayout'));
const ProAgenda = lazy(() => import('@/features/professional/components/ProAgenda'));
const PatientRecord = lazy(() => import('@/features/professional/components/PatientRecord'));
const AdminScreen = lazy(() => import('@/features/admin/components/AdminScreen'));

export function ScreenFallback() {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={t('common.loading')}
      className="flex min-h-[50vh] items-center justify-center p-6 text-ink/70"
    >
      <div className="flex flex-col items-center gap-3">
        <div
          className="h-8 w-8 animate-spin rounded-full border-2 border-sage/20 border-t-sage"
          aria-hidden="true"
        />
        <p className="text-sm">{t('common.loading')}</p>
      </div>
    </div>
  );
}

function RootRedirect() {
  const { session, profile, loading } = useAuth();
  if (loading) return null;
  if (!session) return <Navigate to="/login" replace />;
  return profile ? <Navigate to={homePathFor(profile.role)} replace /> : null;
}

export default function App() {
  // Lien « Mot de passe oublié » ouvert dans l'APK (#88).
  useRecoveryDeepLink();
  // Jeton push rafraîchi après la connexion, si l'autorisation est déjà donnée (#116).
  usePushBootstrap();
  // Zones actives à jour dans le système si la surveillance est active (#119).
  useZoneMonitorBootstrap();
  // Réponse à « Allez-vous bien ? » depuis la notification (#120).
  useCheckinActions();
  // Réponse au suivi « Avez-vous pris… ? » depuis la notification (#204).
  useFollowUpActions();
  // Import Health Connect à l'ouverture, si la personne l'a activé (#124).
  useHealthImportBootstrap();
  useVoiceQueue();
  return (
    <Suspense fallback={<ScreenFallback />}>
      <Routes>
        <Route path="/" element={<RootRedirect />} />
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<SignUp />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />

        {/* ----- Espace patient ----- */}
        <Route element={<RequireRole roles={['patient']} />}>
          <Route path="/patient" element={<PatientLayout />}>
            <Route index element={<PatientHome />} />
            <Route path="disease" element={<DiseaseScreen />} />
            <Route path="meds" element={<MedicationsScreen />} />
            <Route path="recipes" element={<NutritionScreen />} />
            <Route path="tips" element={<TipsScreen />} />
            <Route path="community" element={<CommunityScreen />} />
            <Route path="journal" element={<JournalScreen />} />
            <Route path="voice" element={<VoiceScreen />} />
            <Route path="calendar" element={<CalendarScreen />} />
            <Route path="tracking" element={<TrackingScreen />} />
            <Route path="experiments" element={<ExperimentsScreen />} />
            <Route path="experiments/:id" element={<ExperimentDetail />} />
            <Route path="measurements" element={<MeasurementsScreen />} />
            <Route path="treatments" element={<TreatmentsScreen />} />
            <Route path="treatments/:id" element={<TreatmentDetail />} />
            <Route path="sos" element={<SosScreen />} />
            <Route path="checkin" element={<CheckinScreen />} />
            <Route path="devices" element={<DevicesScreen />} />
            <Route path="devices/new" element={<AddDeviceWizard />} />
            <Route path="devices/scan" element={<ScanDeviceScreen />} />
            <Route path="assistant" element={<CrohnBotScreen />} />
            <Route path="settings" element={<Settings />} />
            <Route path="circle" element={<CircleScreen />} />
            <Route path="zones" element={<ZonesScreen />} />
            <Route path="zones/propose/:patientId" element={<ZoneProposalScreen />} />
          </Route>
        </Route>

        {/* ----- Espace médecin ----- */}
        <Route element={<RequireRole roles={['doctor']} />}>
          <Route path="/doctor" element={<ProLayout />}>
            <Route index element={<ProDashboard />} />
            <Route path="patients/:id" element={<PatientRecord />} />
            <Route path="agenda" element={<ProAgenda />} />
            <Route path="settings" element={<Settings />} />
          </Route>
        </Route>

        {/* ----- Espace infirmier ----- */}
        <Route element={<RequireRole roles={['nurse']} />}>
          <Route path="/nurse" element={<ProLayout />}>
            <Route index element={<ProDashboard />} />
            <Route path="patients/:id" element={<PatientRecord />} />
            <Route path="agenda" element={<ProAgenda />} />
            <Route path="settings" element={<Settings />} />
          </Route>
        </Route>

        {/* ----- Administration (droit en plus du rôle, ADR-0032) ----- */}
        <Route
          path="/admin"
          element={
            <RequireAdmin>
              <AdminScreen />
            </RequireAdmin>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
