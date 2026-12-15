import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthProvider';
import { useIsAdmin } from '../hooks';

/** Garde de l'écran Administration : seulement pour un compte administrateur (la base revérifie chaque appel). */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  const isAdmin = useIsAdmin();
  if (loading) return <div className="p-6 text-center">…</div>;
  if (!session) return <Navigate to="/login" replace />;
  if (isAdmin === null) return <div className="p-6 text-center">…</div>;
  if (!isAdmin) return <Navigate to="/" replace />;
  return <>{children}</>;
}
