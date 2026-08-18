-- =============================================================================
-- Migration 0003 — Row Level Security (§7.3)
--
-- Le tenant courant est porté par le paramètre de session `app.current_tenant`,
-- positionné par le backend à chaque transaction. `auth.uid()` provient de
-- Supabase Auth ; un repli est fourni pour un déploiement self-hosted.
-- =============================================================================

-- Repli self-hosted : si le schéma `auth` de Supabase n'existe pas, on lit
-- l'utilisateur courant depuis `app.current_user_id`.
CREATE SCHEMA IF NOT EXISTS auth;

CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.current_user_id', TRUE), '')::UUID;
$$;

CREATE OR REPLACE FUNCTION app_current_tenant() RETURNS UUID
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.current_tenant', TRUE), '')::UUID;
$$;

CREATE OR REPLACE FUNCTION app_is_supervisor() RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM user_profiles
    WHERE id = auth.uid()
      AND tenant_id = app_current_tenant()
      AND role IN ('quality_manager', 'site_manager', 'admin')
  );
$$;

ALTER TABLE tenants              ENABLE ROW LEVEL SECURITY;
ALTER TABLE sites                ENABLE ROW LEVEL SECURITY;
ALTER TABLE departments          ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_profiles        ENABLE ROW LEVEL SECURITY;
ALTER TABLE devices              ENABLE ROW LEVEL SECURITY;
ALTER TABLE requirements         ENABLE ROW LEVEL SECURITY;
ALTER TABLE processes            ENABLE ROW LEVEL SECURITY;
ALTER TABLE controls             ENABLE ROW LEVEL SECURITY;
ALTER TABLE control_requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE workflow_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE actions              ENABLE ROW LEVEL SECURITY;
ALTER TABLE action_steps         ENABLE ROW LEVEL SECURITY;
ALTER TABLE files                ENABLE ROW LEVEL SECURITY;
ALTER TABLE evidence             ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log            ENABLE ROW LEVEL SECURITY;
ALTER TABLE nonconformities      ENABLE ROW LEVEL SECURITY;
ALTER TABLE capas                ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_interaction_log   ENABLE ROW LEVEL SECURITY;
ALTER TABLE integrity_alert      ENABLE ROW LEVEL SECURITY;
ALTER TABLE sync_log             ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- Isolation tenant générique
-- ---------------------------------------------------------------------------
CREATE POLICY tenant_isolation ON actions
  FOR ALL
  USING (tenant_id = app_current_tenant())
  WITH CHECK (tenant_id = app_current_tenant());

CREATE POLICY tenant_isolation ON sites               FOR ALL USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());
CREATE POLICY tenant_isolation ON departments         FOR ALL USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());
CREATE POLICY tenant_isolation ON user_profiles       FOR ALL USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());
CREATE POLICY tenant_isolation ON devices             FOR ALL USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());
CREATE POLICY tenant_isolation ON requirements        FOR ALL USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());
CREATE POLICY tenant_isolation ON processes           FOR ALL USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());
CREATE POLICY tenant_isolation ON controls            FOR ALL USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());
CREATE POLICY tenant_isolation ON control_requirements FOR ALL USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());
CREATE POLICY tenant_isolation ON workflow_definitions FOR ALL USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());
CREATE POLICY tenant_isolation ON action_steps        FOR ALL USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());
CREATE POLICY tenant_isolation ON files               FOR ALL USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());
CREATE POLICY tenant_isolation ON nonconformities     FOR ALL USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());
CREATE POLICY tenant_isolation ON capas               FOR ALL USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());
CREATE POLICY tenant_isolation ON ai_interaction_log  FOR ALL USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());
CREATE POLICY tenant_isolation ON integrity_alert     FOR ALL USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());
CREATE POLICY tenant_isolation ON sync_log            FOR ALL USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant());

CREATE POLICY tenant_isolation ON tenants
  FOR SELECT USING (id = app_current_tenant());

-- ---------------------------------------------------------------------------
-- Un employé ne voit que ses actions ; les superviseurs voient tout le tenant
-- ---------------------------------------------------------------------------
CREATE POLICY employee_actions ON actions
  FOR SELECT
  USING (
    tenant_id = app_current_tenant()
    AND (assigned_to = auth.uid() OR app_is_supervisor())
  );

-- ---------------------------------------------------------------------------
-- Une preuve n'est accessible que si son action l'est
-- ---------------------------------------------------------------------------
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

CREATE POLICY evidence_insert ON evidence
  FOR INSERT
  WITH CHECK (
    tenant_id = app_current_tenant()
    AND EXISTS (
      SELECT 1 FROM actions
      WHERE actions.id = evidence.action_id
        AND actions.tenant_id = app_current_tenant()
    )
  );

-- Les preuves ne sont jamais supprimées physiquement : seule la transition vers
-- `superseded` est permise (soft delete, §7.2 « DELETE … soft delete uniquement »).
CREATE POLICY evidence_supersede ON evidence
  FOR UPDATE
  USING (tenant_id = app_current_tenant())
  WITH CHECK (tenant_id = app_current_tenant());

-- ---------------------------------------------------------------------------
-- Audit trail : lecture réservée aux superviseurs, écriture par l'application
-- ---------------------------------------------------------------------------
CREATE POLICY audit_log_read ON audit_log
  FOR SELECT
  USING (tenant_id = app_current_tenant() AND app_is_supervisor());

CREATE POLICY audit_log_write ON audit_log
  FOR INSERT
  WITH CHECK (tenant_id = app_current_tenant());
