import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { useCirclePeople } from '../hooks';
import { ProposeZoneSection } from './ProposeZoneSection';

/** Écran du proche : proposer une zone à la personne dont il fait partie du cercle (#118). */
export default function ZoneProposalScreen() {
  const { t } = useTranslation();
  const { patientId = '' } = useParams();
  const people = useCirclePeople();
  return (
    <div className="flex flex-col gap-4 p-4">
      <ScreenHeader title={t('zones.proposeTitle')} backTo="/patient/circle" />
      <ProposeZoneSection patientId={patientId} name={people.data?.[patientId]} />
    </div>
  );
}
