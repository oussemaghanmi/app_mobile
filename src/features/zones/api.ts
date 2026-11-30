// Accès à Supabase pour les zones de sécurité (#118) : seul fichier de la fonctionnalité qui appelle la base.
// Les coordonnées ne sont envoyées qu'à la création et ne sont jamais relues ni journalisées.
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/errors';
import type { NewZone, Zone, ZoneResult, ZoneStatus } from './types';

const COLUMNS = 'id, patient_id, name, radius_m, status, created_by, created_at';

export async function listZones(patientId: string): Promise<Zone[]> {
  const rows = unwrap(
    await supabase.from('safe_zones').select(COLUMNS).eq('patient_id', patientId).order('created_at'),
  );
  return (rows ?? []).map((r) => ({
    id: r.id,
    patientId: r.patient_id,
    name: r.name,
    radiusM: r.radius_m,
    status: r.status as ZoneStatus,
    createdBy: r.created_by,
    createdAt: r.created_at,
  }));
}

/** Messages techniques jamais remontés tels quels : ils pourraient contenir des valeurs de la ligne. */
const toResult = (error: { message: string; code?: string } | null): ZoneResult =>
  !error ? 'ok' : error.message.includes('20 zones actives') ? 'too_many_active' : 'error';

export async function createZone(z: NewZone): Promise<ZoneResult> {
  const { error } = await supabase.from('safe_zones').insert({
    patient_id: z.patientId,
    name: z.name,
    center_lat: z.lat,
    center_lng: z.lng,
    radius_m: z.radiusM,
    status: z.status,
  });
  return toResult(error);
}

export async function setZoneStatus(id: string, status: ZoneStatus): Promise<ZoneResult> {
  const { error } = await supabase.from('safe_zones').update({ status }).eq('id', id);
  return toResult(error);
}

export async function deleteZone(id: string): Promise<void> {
  unwrap(await supabase.from('safe_zones').delete().eq('id', id));
}

/** Prénom et nom des personnes de mon cercle (pour dire qui propose une zone), par identifiant. */
export async function listCirclePeople(): Promise<Record<string, string>> {
  const rows = unwrap(await supabase.rpc('circle_overview')) ?? [];
  const names: Record<string, string> = {};
  for (const r of rows) names[r.other_id] = `${r.other_first_name} ${r.other_last_name}`.trim();
  return names;
}
