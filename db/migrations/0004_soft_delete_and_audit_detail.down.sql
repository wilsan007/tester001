-- Rollback de 0004.
DROP POLICY IF EXISTS evidence_access ON evidence;
CREATE POLICY evidence_access ON evidence
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM actions
      WHERE actions.id = evidence.action_id
        AND actions.tenant_id = app_current_tenant()
        AND (actions.assigned_to = auth.uid() OR app_is_supervisor())
    )
  );

DROP POLICY IF EXISTS employee_actions ON actions;
CREATE POLICY employee_actions ON actions
  FOR SELECT
  USING (
    tenant_id = app_current_tenant()
    AND (assigned_to = auth.uid() OR app_is_supervisor())
  );

ALTER TABLE capas DROP CONSTRAINT IF EXISTS capas_effectiveness_schedule;
ALTER TABLE capas DROP COLUMN IF EXISTS effectiveness_due_at;
ALTER TABLE capas DROP COLUMN IF EXISTS implemented_at;

ALTER TABLE audit_log
  DROP COLUMN IF EXISTS reason,
  DROP COLUMN IF EXISTS after_snapshot,
  DROP COLUMN IF EXISTS before_snapshot,
  DROP COLUMN IF EXISTS entity_version;

DROP INDEX IF EXISTS idx_capas_live;
DROP INDEX IF EXISTS idx_nonconformities_live;
DROP INDEX IF EXISTS idx_evidence_live;
DROP INDEX IF EXISTS idx_actions_live;

ALTER TABLE capas           DROP CONSTRAINT IF EXISTS capas_deletion_complete;
ALTER TABLE nonconformities DROP CONSTRAINT IF EXISTS nonconformities_deletion_complete;
ALTER TABLE evidence        DROP CONSTRAINT IF EXISTS evidence_deletion_complete;
ALTER TABLE actions         DROP CONSTRAINT IF EXISTS actions_deletion_complete;

ALTER TABLE capas           DROP COLUMN IF EXISTS deletion_reason, DROP COLUMN IF EXISTS deleted_by, DROP COLUMN IF EXISTS deleted_at;
ALTER TABLE nonconformities DROP COLUMN IF EXISTS deletion_reason, DROP COLUMN IF EXISTS deleted_by, DROP COLUMN IF EXISTS deleted_at;
ALTER TABLE evidence        DROP COLUMN IF EXISTS deletion_reason, DROP COLUMN IF EXISTS deleted_by, DROP COLUMN IF EXISTS deleted_at;
ALTER TABLE actions         DROP COLUMN IF EXISTS deletion_reason, DROP COLUMN IF EXISTS deleted_by, DROP COLUMN IF EXISTS deleted_at;
