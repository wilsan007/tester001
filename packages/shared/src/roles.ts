import { z } from 'zod';

export const roleSchema = z.enum([
  'operator',
  'process_owner',
  'document_controller',
  'lead_auditor',
  'site_manager',
  'quality_manager',
  'admin',
]);

export const ROLES = roleSchema.options;
export type Role = z.infer<typeof roleSchema>;

/** Rôles autorisés à voir/administrer l'ensemble des actions du tenant (§7.3). */
export const SUPERVISOR_ROLES: readonly Role[] = ['quality_manager', 'site_manager', 'admin'];

/** Rôles autorisés à approuver une action soumise. */
export const APPROVER_ROLES: readonly Role[] = ['quality_manager', 'site_manager', 'admin', 'process_owner'];

export function isSupervisor(role: Role): boolean {
  return SUPERVISOR_ROLES.includes(role);
}
