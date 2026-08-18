import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { SessionUser } from '../api/types.js';

interface SessionState {
  token: string | null;
  user: SessionUser | null;
  signIn: (token: string, user: SessionUser) => void;
  signOut: () => void;
}

/**
 * Session d'authentification.
 * Persistée pour survivre au rechargement de la PWA sur le terrain.
 */
export const useSession = create<SessionState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      signIn: (token, user) => set({ token, user }),
      signOut: () => set({ token: null, user: null }),
    }),
    { name: 'cep.session' },
  ),
);

const SUPERVISOR_ROLES = ['quality_manager', 'site_manager', 'admin'];

export function isSupervisorRole(role: string | undefined): boolean {
  return role !== undefined && SUPERVISOR_ROLES.includes(role);
}
