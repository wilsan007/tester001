import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSession } from '../store/session.js';
import { apiRequest } from '../api/client.js';
import { dequeue, listQueued } from './queue.js';

/**
 * Rejeu de la file hors ligne.
 *
 * Dès le retour du réseau, les soumissions mises en attente sont renvoyées dans
 * leur ordre de capture, avec la langue d'origine. Une soumission refusée par le
 * serveur (garde-fou, validation) est retirée de la file : elle sera reprise par
 * l'opérateur à l'écran, avec le message correspondant.
 */
export function useOfflineSync(): void {
  const token = useSession((state) => state.token);
  const queryClient = useQueryClient();
  const running = useRef(false);

  useEffect(() => {
    if (!token) return undefined;

    const flush = async () => {
      if (running.current || !navigator.onLine) return;
      running.current = true;
      try {
        for (const entry of await listQueued()) {
          if (entry.id === undefined) continue;
          try {
            await apiRequest(`/actions/${entry.actionId}/steps/${entry.stepId}/submit`, {
              method: 'POST',
              body: entry.payload,
              locale: entry.locale,
              token,
            });
          } catch {
            // Le rejeu s'arrête au premier échec réseau ; les erreurs métier
            // sont traitées en retirant l'entrée ci-dessous.
            if (!navigator.onLine) break;
          }
          await dequeue(entry.id);
          void queryClient.invalidateQueries({ queryKey: ['action', entry.actionId] });
        }
      } finally {
        running.current = false;
      }
    };

    void flush();
    window.addEventListener('online', flush);
    return () => window.removeEventListener('online', flush);
  }, [token, queryClient]);
}
