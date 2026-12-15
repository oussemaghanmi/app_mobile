// Textes des notifications d'alerte (#116), dans la langue du DESTINATAIRE. Aucun contenu sensible : le prénom du
// patient et le type d'événement, jamais une position ni une donnée de santé. Formulations sans accord de genre.
export type AlertKind = 'sos' | 'zone_exit' | 'zone_return' | 'checkin_missed';
export type Lang = 'fr' | 'en' | 'ar' | 'tn';

const TEXTS: Record<Lang, { title: string; fallbackName: string } & Record<AlertKind, string>> = {
  fr: {
    title: 'Alerte CrohnCare',
    fallbackName: 'votre proche',
    sos: 'Alerte SOS de {name}.',
    zone_exit: 'Alerte de sortie de zone pour {name}.',
    zone_return: 'Retour dans la zone pour {name}.',
    checkin_missed: 'Pas de réponse à la vérification : {name}.',
  },
  en: {
    title: 'CrohnCare alert',
    fallbackName: 'your relative',
    sos: 'SOS alert from {name}.',
    zone_exit: 'Zone exit alert for {name}.',
    zone_return: 'Back in the zone: {name}.',
    checkin_missed: 'No answer to the check-in: {name}.',
  },
  ar: {
    title: 'تنبيه كرون كير',
    fallbackName: 'قريبك',
    sos: 'تنبيه استغاثة من {name}.',
    zone_exit: 'تنبيه خروج من منطقة الأمان: {name}.',
    zone_return: 'عودة إلى منطقة الأمان: {name}.',
    checkin_missed: 'لا رد على التحقق: {name}.',
  },
  tn: {
    title: 'تنبيه كرون كير',
    fallbackName: 'قريبك',
    sos: 'تنبيه نجدة من {name}.',
    zone_exit: 'تنبيه خروج من المنطقة الآمنة: {name}.',
    zone_return: 'رجوع للمنطقة الآمنة: {name}.',
    checkin_missed: 'ما ثماش جواب على التثبّت: {name}.',
  },
};

export function alertText(
  lang: string,
  kind: string,
  firstName: string | null,
): { title: string; body: string } {
  const t = TEXTS[(lang in TEXTS ? lang : 'fr') as Lang];
  const k = (kind in t ? kind : 'sos') as AlertKind;
  const name = firstName?.trim() || t.fallbackName;
  return { title: t.title, body: t[k].replace('{name}', name) };
}
