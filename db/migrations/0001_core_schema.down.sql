-- Rollback de 0001.
DROP TABLE IF EXISTS files;
DROP TABLE IF EXISTS action_steps;
DROP TABLE IF EXISTS actions;
DROP TABLE IF EXISTS workflow_definitions;
DROP TABLE IF EXISTS control_requirements;
DROP TABLE IF EXISTS controls;
DROP TABLE IF EXISTS processes;
DROP TABLE IF EXISTS requirements;
DROP TABLE IF EXISTS devices;
DROP TABLE IF EXISTS user_profiles;
DROP TABLE IF EXISTS departments;
DROP TABLE IF EXISTS sites;
DROP TABLE IF EXISTS tenants;

DROP TYPE IF EXISTS step_type_enum;
DROP TYPE IF EXISTS capa_status_enum;
DROP TYPE IF EXISTS nc_status_enum;
DROP TYPE IF EXISTS nc_severity_enum;
DROP TYPE IF EXISTS evidence_status_enum;
DROP TYPE IF EXISTS evidence_type_enum;
DROP TYPE IF EXISTS action_status_enum;
DROP TYPE IF EXISTS user_role_enum;
