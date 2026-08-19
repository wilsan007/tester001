-- =============================================================================
-- Migration 0004 — Suppression logique et enrichissement de l'audit trail
--
-- Corrige trois écarts relevés lors de la revue de logique métier :
--   1. §2.4 — les objets qualité critiques doivent porter la trace de leur
--      retrait (qui, quand, pourquoi) au lieu d'être supprimés physiquement ;
--   2. §65 — le journal d'audit doit conserver la version de l'objet, ses états
--      avant / après et le motif de l'opération ;
--   3. §23 — la vérification d'efficacité d'une CAPA n'est exigible qu'après le
--      délai d'attente configuré, qui court à partir de l'implémentation.
-- Réversible : voir 0004_soft_delete_and_audit_detail.down.sql
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Suppression logique des objets qualité critiques
-- ---------------------------------------------------------------------------
ALTER TABLE actions
  ADD COLUMN deleted_at      TIMESTAMPTZ,
  ADD COLUMN deleted_by      UUID REFERENCES user_profiles(id),
  ADD COLUMN deletion_reason TEXT;

ALTER TABLE evidence
  ADD COLUMN deleted_at      TIMESTAMPTZ,
  ADD COLUMN deleted_by      UUID REFERENCES user_profiles(id),
  ADD COLUMN deletion_reason TEXT;

ALTER TABLE nonconformities
  ADD COLUMN deleted_at      TIMESTAMPTZ,
  ADD COLUMN deleted_by      UUID REFERENCES user_profiles(id),
  ADD COLUMN deletion_reason TEXT;

ALTER TABLE capas
  ADD COLUMN deleted_at      TIMESTAMPTZ,
  ADD COLUMN deleted_by      UUID REFERENCES user_profiles(id),
  ADD COLUMN deletion_reason TEXT;

-- Un retrait est toujours motivé et attribué : les trois colonnes se
-- renseignent ensemble, jamais l'une sans les autres.
ALTER TABLE actions ADD CONSTRAINT actions_deletion_complete CHECK (
  (deleted_at IS NULL AND deleted_by IS NULL AND deletion_reason IS NULL)
  OR (deleted_at IS NOT NULL AND deleted_by IS NOT NULL AND char_length(trim(deletion_reason)) >= 20)
);
ALTER TABLE evidence ADD CONSTRAINT evidence_deletion_complete CHECK (
  (deleted_at IS NULL AND deleted_by IS NULL AND deletion_reason IS NULL)
  OR (deleted_at IS NOT NULL AND deleted_by IS NOT NULL AND char_length(trim(deletion_reason)) >= 20)
);
ALTER TABLE nonconformities ADD CONSTRAINT nonconformities_deletion_complete CHECK (
  (deleted_at IS NULL AND deleted_by IS NULL AND deletion_reason IS NULL)
  OR (deleted_at IS NOT NULL AND deleted_by IS NOT NULL AND char_length(trim(deletion_reason)) >= 20)
);
ALTER TABLE capas ADD CONSTRAINT capas_deletion_complete CHECK (
  (deleted_at IS NULL AND deleted_by IS NULL AND deletion_reason IS NULL)
  OR (deleted_at IS NOT NULL AND deleted_by IS NOT NULL AND char_length(trim(deletion_reason)) >= 20)
);

-- Les lectures métier ne portent que sur les lignes vivantes : les index
-- partiels évitent de parcourir l'historique retiré.
CREATE INDEX idx_actions_live         ON actions(tenant_id, assigned_to, status) WHERE deleted_at IS NULL;
CREATE INDEX idx_evidence_live        ON evidence(tenant_id, action_id)          WHERE deleted_at IS NULL;
CREATE INDEX idx_nonconformities_live ON nonconformities(tenant_id, status)      WHERE deleted_at IS NULL;
CREATE INDEX idx_capas_live           ON capas(tenant_id, status)                WHERE deleted_at IS NULL;

-- ---------------------------------------------------------------------------
-- 2. Audit trail : version de l'objet, états avant / après, motif
-- ---------------------------------------------------------------------------
ALTER TABLE audit_log
  ADD COLUMN entity_version INTEGER,
  ADD COLUMN before_snapshot JSONB,
  ADD COLUMN after_snapshot  JSONB,
  ADD COLUMN reason          TEXT;

-- ---------------------------------------------------------------------------
-- 3. CAPA : point de départ et exigibilité de la vérification d'efficacité
-- ---------------------------------------------------------------------------
ALTER TABLE capas
  ADD COLUMN implemented_at        TIMESTAMPTZ,
  ADD COLUMN effectiveness_due_at  TIMESTAMPTZ;

-- Une CAPA implémentée porte nécessairement sa date d'exigibilité : sans elle,
-- le délai d'attente du §23 ne serait pas opposable.
ALTER TABLE capas ADD CONSTRAINT capas_effectiveness_schedule CHECK (
  implemented_at IS NULL OR effectiveness_due_at IS NOT NULL
);

-- ---------------------------------------------------------------------------
-- 4. Policies : une ligne supprimée logiquement sort des lectures métier
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS employee_actions ON actions;
CREATE POLICY employee_actions ON actions
  FOR SELECT
  USING (
    tenant_id = app_current_tenant()
    AND deleted_at IS NULL
    AND (assigned_to = auth.uid() OR app_is_supervisor())
  );

DROP POLICY IF EXISTS evidence_access ON evidence;
CREATE POLICY evidence_access ON evidence
  FOR SELECT
  USING (
    deleted_at IS NULL
    AND EXISTS (
      SELECT 1 FROM actions
      WHERE actions.id = evidence.action_id
        AND actions.tenant_id = app_current_tenant()
        AND actions.deleted_at IS NULL
        AND (actions.assigned_to = auth.uid() OR app_is_supervisor())
    )
  );
