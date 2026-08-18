import Dexie, { type Table } from 'dexie';

/**
 * File d'attente hors ligne (PWA / IndexedDB — §7.1).
 *
 * Les soumissions d'étapes réalisées sans réseau sont conservées localement puis
 * rejouées dans l'ordre. Chaque entrée conserve la langue d'origine afin que les
 * messages de garde-fou reviennent dans la langue de l'opérateur.
 */

export interface QueuedSubmission {
  id?: number;
  actionId: string;
  stepId: string;
  payload: { value?: string | null; justification?: string | null; fileId?: string | null };
  locale: 'fr' | 'en';
  queuedAt: string;
}

class OfflineDatabase extends Dexie {
  submissions!: Table<QueuedSubmission, number>;

  constructor() {
    super('cep-offline');
    this.version(1).stores({ submissions: '++id, actionId, stepId, queuedAt' });
  }
}

const database = new OfflineDatabase();

export async function enqueueSubmission(entry: Omit<QueuedSubmission, 'id'>): Promise<void> {
  await database.submissions.add(entry);
}

export async function listQueued(): Promise<QueuedSubmission[]> {
  return database.submissions.orderBy('queuedAt').toArray();
}

export async function countQueued(): Promise<number> {
  return database.submissions.count();
}

export async function dequeue(id: number): Promise<void> {
  await database.submissions.delete(id);
}
