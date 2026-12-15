import { useEffect, useState } from 'react';
import { useAuth } from '@/features/auth/AuthProvider';
import { fetchIsAdmin } from './api';

/** `null` pendant la vérification, puis `true`/`false`. */
export function useIsAdmin(): boolean | null {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  useEffect(() => {
    if (!userId) {
      setIsAdmin(false);
      return;
    }
    let alive = true;
    setIsAdmin(null);
    fetchIsAdmin()
      .then((v) => alive && setIsAdmin(v))
      .catch(() => alive && setIsAdmin(false));
    return () => {
      alive = false;
    };
  }, [userId]);
  return isAdmin;
}
