-- Rollback de 0002.
DROP TABLE IF EXISTS sync_log;
DROP TABLE IF EXISTS integrity_alert;
DROP TABLE IF EXISTS security_alert;
DROP TABLE IF EXISTS ai_interaction_log;
DROP TABLE IF EXISTS capas;
DROP TABLE IF EXISTS nonconformities;
DROP RULE IF EXISTS audit_log_no_delete ON audit_log;
DROP RULE IF EXISTS audit_log_no_update ON audit_log;
DROP TABLE IF EXISTS audit_log;
DROP TABLE IF EXISTS evidence;
