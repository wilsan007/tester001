-- =============================================================================
-- Migration 0001 — Schéma de base (tenants, sites, utilisateurs, workflows)
-- Compliance Execution Platform — Module ISO 9001
--
-- Aucune reproduction de texte normatif ISO : seuls des identifiants de clause,
-- des workflows métier et des preuves d'exécution sont stockés (§1.1).
-- Réversible : voir 0001_core_schema.down.sql
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ---------------------------------------------------------------------------
-- Types énumérés
-- ---------------------------------------------------------------------------
CREATE TYPE user_role_enum AS ENUM (
  'operator', 'process_owner', 'document_controller', 'lead_auditor',
  'site_manager', 'quality_manager', 'admin'
);

CREATE TYPE action_status_enum AS ENUM (
  'assigned', 'in_progress', 'blocked', 'submitted', 'approved', 'rejected'
);

CREATE TYPE evidence_type_enum AS ENUM (
  'manual', 'photo', 'file', 'sensor', 'system', 'signature'
);

CREATE TYPE evidence_status_enum AS ENUM (
  'pending', 'validated', 'rejected', 'superseded'
);

CREATE TYPE nc_severity_enum AS ENUM ('minor', 'major', 'critical');

CREATE TYPE nc_status_enum AS ENUM (
  'open', 'contained', 'under_investigation', 'capa_open', 'closed'
);

CREATE TYPE capa_status_enum AS ENUM (
  'draft', 'root_cause_analysis', 'action_planned', 'implemented',
  'effectiveness_check', 'closed', 'reopened'
);

CREATE TYPE step_type_enum AS ENUM (
  'instruction', 'text_input', 'number_input', 'choice', 'checkbox', 'date',
  'signature', 'photo', 'file_upload', 'barcode_scan', 'qr_scan',
  'sensor_value', 'location_check', 'confirmation', 'knowledge_question',
  'approval'
);

-- ---------------------------------------------------------------------------
-- Tenants et organisation
-- ---------------------------------------------------------------------------
CREATE TABLE tenants (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                      TEXT NOT NULL,
  industry                  TEXT NOT NULL,
  timezone                  TEXT NOT NULL DEFAULT 'UTC',
  -- Politique tenant : la séparation des rôles interdit à l'exécutant
  -- d'approuver sa propre action (§7.4, scénario 5).
  require_segregation_of_duties BOOLEAN NOT NULL DEFAULT TRUE,
  -- Délai d'attente par défaut avant vérification d'efficacité CAPA (§4.7.1).
  capa_effectiveness_wait_months INTEGER NOT NULL DEFAULT 3,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE sites (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  timezone    TEXT NOT NULL DEFAULT 'UTC',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_sites_tenant ON sites(tenant_id);

CREATE TABLE departments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  site_id     UUID NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  name        TEXT NOT NULL
);
CREATE INDEX idx_departments_tenant ON departments(tenant_id);

CREATE TABLE user_profiles (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  email          TEXT NOT NULL,
  full_name      TEXT NOT NULL,
  role           user_role_enum NOT NULL,
  site_id        UUID REFERENCES sites(id),
  department_id  UUID REFERENCES departments(id),
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, email)
);
CREATE INDEX idx_user_profiles_tenant ON user_profiles(tenant_id);

CREATE TABLE devices (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  label        TEXT NOT NULL,
  platform     TEXT,
  last_seen_at TIMESTAMPTZ
);
CREATE INDEX idx_devices_tenant ON devices(tenant_id);

-- ---------------------------------------------------------------------------
-- Référentiel : exigences, processus, contrôles
-- ---------------------------------------------------------------------------

-- Exigences : identifiants et reformulations opérationnelles seulement.
-- Le texte normatif ISO n'est jamais stocké (RÈGLE ABSOLUE §1.1).
CREATE TABLE requirements (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  standard                 TEXT NOT NULL DEFAULT 'ISO9001',
  clause                   TEXT NOT NULL,
  operational_requirement  TEXT NOT NULL,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, standard, clause)
);
CREATE INDEX idx_requirements_tenant_clause ON requirements(tenant_id, clause);

CREATE TABLE processes (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  site_id     UUID REFERENCES sites(id),
  code        TEXT NOT NULL,
  name        TEXT NOT NULL,
  owner_id    UUID REFERENCES user_profiles(id),
  UNIQUE (tenant_id, code)
);
CREATE INDEX idx_processes_tenant ON processes(tenant_id);

-- Contrôles opérationnels. Principe « One Control → Multiple Requirements » (§1.2) :
-- la couverture est tracée dans control_requirements sans dupliquer le travail.
CREATE TABLE controls (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  code         TEXT NOT NULL,
  name         TEXT NOT NULL,
  process_id   UUID REFERENCES processes(id),
  frequency    TEXT NOT NULL,
  -- Seuils faisant autorité. L'IA les LIT, ne les génère jamais (§5.3).
  target_value NUMERIC,
  min_value    NUMERIC,
  max_value    NUMERIC,
  unit         TEXT,
  UNIQUE (tenant_id, code)
);
CREATE INDEX idx_controls_tenant ON controls(tenant_id);

CREATE TABLE control_requirements (
  tenant_id      UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  control_id     UUID NOT NULL REFERENCES controls(id) ON DELETE CASCADE,
  requirement_id UUID NOT NULL REFERENCES requirements(id) ON DELETE CASCADE,
  PRIMARY KEY (control_id, requirement_id)
);
CREATE INDEX idx_control_requirements_tenant ON control_requirements(tenant_id);

-- ---------------------------------------------------------------------------
-- Workflows métier (définis par le responsable qualité, versionnés)
-- ---------------------------------------------------------------------------
CREATE TABLE workflow_definitions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  workflow_key     TEXT NOT NULL,               -- ex. WF_CONTEXT_ANALYSIS
  name             TEXT NOT NULL,
  standard_clause  TEXT NOT NULL,
  version          INTEGER NOT NULL DEFAULT 1,
  owner_role       user_role_enum NOT NULL,
  frequency        TEXT NOT NULL,
  is_published     BOOLEAN NOT NULL DEFAULT FALSE,
  definition       JSONB NOT NULL,              -- arbre actions/étapes validé par Zod
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by       UUID REFERENCES user_profiles(id),
  UNIQUE (tenant_id, workflow_key, version)
);
CREATE INDEX idx_workflow_definitions_tenant ON workflow_definitions(tenant_id, workflow_key);

-- ---------------------------------------------------------------------------
-- Exécution terrain
-- ---------------------------------------------------------------------------
CREATE TABLE actions (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  workflow_key          TEXT NOT NULL,
  workflow_version      INTEGER NOT NULL,
  action_definition_id  TEXT NOT NULL,          -- ex. ACT_CTX_001
  title                 TEXT NOT NULL,
  clause                TEXT NOT NULL,
  site_id               UUID REFERENCES sites(id),
  process_id            UUID REFERENCES processes(id),
  assigned_to           UUID NOT NULL REFERENCES user_profiles(id),
  status                action_status_enum NOT NULL DEFAULT 'assigned',
  due_at                TIMESTAMPTZ,
  started_at            TIMESTAMPTZ,
  submitted_at          TIMESTAMPTZ,
  approved_at           TIMESTAMPTZ,
  approved_by           UUID REFERENCES user_profiles(id),
  blocked_reason        TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_actions_tenant_assignee ON actions(tenant_id, assigned_to, status);
CREATE INDEX idx_actions_tenant_clause ON actions(tenant_id, clause);
CREATE INDEX idx_actions_due ON actions(tenant_id, due_at) WHERE status <> 'approved';

CREATE TABLE action_steps (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  action_id           UUID NOT NULL REFERENCES actions(id) ON DELETE CASCADE,
  step_definition_id  TEXT NOT NULL,            -- ex. ST_CTX_001_01
  sequence            INTEGER NOT NULL,
  title               TEXT NOT NULL,
  step_type           step_type_enum NOT NULL,
  required            BOOLEAN NOT NULL DEFAULT TRUE,
  value               TEXT,
  unit                TEXT,
  justification       TEXT,
  file_id             UUID,
  metadata            JSONB NOT NULL DEFAULT '{}'::jsonb,
  submitted_by        UUID REFERENCES user_profiles(id),
  submitted_at        TIMESTAMPTZ,
  triggered_guardrails TEXT[] NOT NULL DEFAULT '{}',
  version             INTEGER NOT NULL DEFAULT 1,
  UNIQUE (action_id, step_definition_id)
);
CREATE INDEX idx_action_steps_tenant_action ON action_steps(tenant_id, action_id);

CREATE TABLE files (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  bucket       TEXT NOT NULL,          -- bucket privé uniquement (§7.1)
  object_key   TEXT NOT NULL,
  mime_type    TEXT NOT NULL,
  size_bytes   BIGINT NOT NULL,
  checksum     VARCHAR(64) NOT NULL,   -- SHA-256
  uploaded_by  UUID NOT NULL REFERENCES user_profiles(id),
  uploaded_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_files_tenant ON files(tenant_id);
CREATE INDEX idx_files_checksum ON files(checksum);
