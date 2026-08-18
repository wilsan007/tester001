-- Rollback de 0003 — retire les policies et désactive RLS.
DROP POLICY IF EXISTS audit_log_write ON audit_log;
DROP POLICY IF EXISTS audit_log_read ON audit_log;
DROP POLICY IF EXISTS evidence_supersede ON evidence;
DROP POLICY IF EXISTS evidence_insert ON evidence;
DROP POLICY IF EXISTS evidence_access ON evidence;
DROP POLICY IF EXISTS employee_actions ON actions;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'tenants','sites','departments','user_profiles','devices','requirements',
    'processes','controls','control_requirements','workflow_definitions',
    'actions','action_steps','files','nonconformities','capas',
    'ai_interaction_log','integrity_alert','sync_log'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

ALTER TABLE evidence  DISABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log DISABLE ROW LEVEL SECURITY;

DROP FUNCTION IF EXISTS app_is_supervisor();
DROP FUNCTION IF EXISTS app_current_tenant();
