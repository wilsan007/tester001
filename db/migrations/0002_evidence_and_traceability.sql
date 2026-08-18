-- =============================================================================
-- Migration 0002 — Preuves, traçabilité, NC/CAPA, journal IA
-- Implémente §6 (conservation et traçabilité) et §5.3 (logging IA).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Table `evidence` — §6.1 de la spécification
-- ---------------------------------------------------------------------------
CREATE TABLE evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id),

  -- Lien vers le contexte
  action_id UUID NOT NULL REFERENCES actions(id),
  step_id UUID REFERENCES action_steps(id),
  control_id UUID REFERENCES controls(id),
  requirement_id UUID REFERENCES requirements(id),
  process_id UUID REFERENCES processes(id),

  -- Origine
  user_id UUID NOT NULL REFERENCES user_profiles(id),
  device_id UUID REFERENCES devices(id),

  -- Contenu
  evidence_type evidence_type_enum NOT NULL, -- manual, photo, file, sensor, system, signature
  file_id UUID REFERENCES files(id),         -- si fichier
  value TEXT,                                -- si valeur saisie
  unit TEXT,                                 -- unité de mesure
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb, -- contexte technique (GPS, température ambiante…)

  -- Intégrité
  checksum VARCHAR(64),                      -- SHA-256 du contenu ou du fichier
  captured_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  submitted_at TIMESTAMPTZ,

  -- Validation
  status evidence_status_enum NOT NULL DEFAULT 'pending',
  validated_by UUID REFERENCES user_profiles(id),
  validated_at TIMESTAMPTZ,

  -- Versionnement
  version INTEGER NOT NULL DEFAULT 1,
  supersedes_id UUID REFERENCES evidence(id),

  -- Conservation (§6.2)
  retention_category TEXT NOT NULL DEFAULT 'default',
  retain_until TIMESTAMPTZ NOT NULL,

  -- Audit
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID NOT NULL,
  updated_at TIMESTAMPTZ,
  updated_by UUID,

  -- Permet des clés étrangères composites garantissant l'appartenance au tenant
  CONSTRAINT evidence_tenant_idx UNIQUE (tenant_id, id)
);

-- Index obligatoires
CREATE INDEX idx_evidence_tenant_action ON evidence(tenant_id, action_id);
CREATE INDEX idx_evidence_tenant_control ON evidence(tenant_id, control_id);
CREATE INDEX idx_evidence_tenant_user ON evidence(tenant_id, user_id, captured_at);
CREATE INDEX idx_evidence_checksum ON evidence(checksum);
CREATE INDEX idx_evidence_retention ON evidence(retain_until) WHERE status <> 'superseded';

-- Une preuve ne peut pas se remplacer elle-même.
ALTER TABLE evidence ADD CONSTRAINT evidence_no_self_supersede CHECK (supersedes_id IS NULL OR supersedes_id <> id);

-- ---------------------------------------------------------------------------
-- Audit trail immuable (R5, §6.3)
-- ---------------------------------------------------------------------------
CREATE TABLE audit_log (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL REFERENCES tenants(id),
  occurred_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  user_id        UUID REFERENCES user_profiles(id),
  correlation_id UUID NOT NULL,
  event_type     TEXT NOT NULL,
  object_type    TEXT NOT NULL,
  object_id      UUID NOT NULL,
  payload        JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX idx_audit_log_tenant_time ON audit_log(tenant_id, occurred_at DESC);
CREATE INDEX idx_audit_log_object ON audit_log(tenant_id, object_type, object_id);
CREATE INDEX idx_audit_log_correlation ON audit_log(correlation_id);

-- L'audit trail est append-only : aucune mise à jour ni suppression.
CREATE RULE audit_log_no_update AS ON UPDATE TO audit_log DO INSTEAD NOTHING;
CREATE RULE audit_log_no_delete AS ON DELETE TO audit_log DO INSTEAD NOTHING;

-- ---------------------------------------------------------------------------
-- Non-conformités et CAPA (clauses 8.7 / 10.2)
-- ---------------------------------------------------------------------------
CREATE TABLE nonconformities (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  reference                   TEXT NOT NULL,
  clause                      TEXT NOT NULL,
  title                       TEXT NOT NULL,
  description                 TEXT NOT NULL,
  severity                    nc_severity_enum NOT NULL,
  status                      nc_status_enum NOT NULL DEFAULT 'open',
  source_action_id            UUID REFERENCES actions(id),
  source_step_id              UUID REFERENCES action_steps(id),
  detected_by                 UUID NOT NULL REFERENCES user_profiles(id),
  detected_at                 TIMESTAMPTZ NOT NULL DEFAULT now(),
  auto_created_by_guardrail   TEXT,
  quality_manager_notified_at TIMESTAMPTZ,
  closed_at                   TIMESTAMPTZ,
  UNIQUE (tenant_id, reference)
);
CREATE INDEX idx_nc_tenant_status ON nonconformities(tenant_id, status);
CREATE INDEX idx_nc_tenant_clause ON nonconformities(tenant_id, clause);

CREATE TABLE capas (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  reference                   TEXT NOT NULL,
  nonconformity_id            UUID NOT NULL REFERENCES nonconformities(id) ON DELETE CASCADE,
  severity                    nc_severity_enum NOT NULL,
  status                      capa_status_enum NOT NULL DEFAULT 'draft',
  immediate_reaction          TEXT,
  root_cause                  TEXT,
  root_cause_method           TEXT,     -- 5_why | ishikawa | fault_tree
  corrective_action           TEXT,
  owner_id                    UUID REFERENCES user_profiles(id),
  due_at                      TIMESTAMPTZ,
  effectiveness_wait_months   INTEGER NOT NULL DEFAULT 3,
  effectiveness_indicator     TEXT,
  effectiveness_baseline      NUMERIC,
  effectiveness_current       NUMERIC,
  effectiveness_verified_at   TIMESTAMPTZ,
  effectiveness_verdict       TEXT CHECK (effectiveness_verdict IN ('effective', 'not_effective')),
  closed_at                   TIMESTAMPTZ,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, reference),
  -- Une CAPA ne peut être clôturée sans vérification d'efficacité concluante
  -- (§7.4 scénario 4 — ERR_EFFECTIVENESS_REQUIRED).
  CONSTRAINT capa_closure_requires_effectiveness CHECK (
    status <> 'closed'
    OR (effectiveness_verified_at IS NOT NULL AND effectiveness_verdict = 'effective')
  )
);
CREATE INDEX idx_capas_tenant_status ON capas(tenant_id, status);

-- ---------------------------------------------------------------------------
-- Journal des interactions IA — §5.3
-- ---------------------------------------------------------------------------
CREATE TABLE ai_interaction_log (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id           UUID NOT NULL REFERENCES user_profiles(id),
  action_id         UUID NOT NULL REFERENCES actions(id),
  step_id           TEXT NOT NULL,
  provider          TEXT NOT NULL,
  model             TEXT NOT NULL,
  prompt_hash       VARCHAR(64) NOT NULL,
  context_hash      VARCHAR(64) NOT NULL,
  response_hash     VARCHAR(64) NOT NULL,
  prompt_tokens     INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  latency_ms        INTEGER NOT NULL,
  degraded          BOOLEAN NOT NULL DEFAULT FALSE,
  rule_violations   JSONB NOT NULL DEFAULT '[]'::jsonb,
  occurred_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_ai_log_tenant_time ON ai_interaction_log(tenant_id, occurred_at DESC);
CREATE INDEX idx_ai_log_action ON ai_interaction_log(tenant_id, action_id);

-- ---------------------------------------------------------------------------
-- Alertes sécurité et intégrité
-- ---------------------------------------------------------------------------

-- Volontairement SANS tenant_id filtrant : une tentative d'accès inter-tenant
-- concerne deux tenants (§7.4 scénario 3). Table réservée à l'exploitation.
CREATE TABLE security_alert (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  occurred_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  alert_type       TEXT NOT NULL,
  user_id          UUID,
  user_tenant_id   UUID,
  target_tenant_id UUID,
  object_type      TEXT NOT NULL,
  object_id        TEXT NOT NULL,
  correlation_id   UUID NOT NULL,
  details          JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX idx_security_alert_time ON security_alert(occurred_at DESC);

CREATE TABLE integrity_alert (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  occurred_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  action_id      UUID NOT NULL REFERENCES actions(id),
  step_id        TEXT,
  guardrail_id   TEXT NOT NULL,
  observed_value TEXT,
  message        TEXT NOT NULL
);
CREATE INDEX idx_integrity_alert_tenant ON integrity_alert(tenant_id, occurred_at DESC);

-- ---------------------------------------------------------------------------
-- Synchronisation hors-ligne (PWA / IndexedDB)
-- ---------------------------------------------------------------------------
CREATE TABLE sync_log (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id           UUID NOT NULL REFERENCES user_profiles(id),
  device_id         UUID REFERENCES devices(id),
  started_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at      TIMESTAMPTZ,
  pushed_count      INTEGER NOT NULL DEFAULT 0,
  conflict_count    INTEGER NOT NULL DEFAULT 0,
  conflicts         JSONB NOT NULL DEFAULT '[]'::jsonb
);
CREATE INDEX idx_sync_log_tenant ON sync_log(tenant_id, started_at DESC);
