-- ProofPass local database bootstrap (SPEC §7, Phase 0). Dev passwords only.
-- Runs once, as the postgres superuser, against database `proofpass`.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE ROLE pp_migrator LOGIN PASSWORD 'pp_migrator_dev';
CREATE ROLE pp_issuer   LOGIN PASSWORD 'pp_issuer_dev';
CREATE ROLE pp_platform LOGIN PASSWORD 'pp_platform_dev';

CREATE SCHEMA issuer   AUTHORIZATION pp_migrator;
CREATE SCHEMA platform AUTHORIZATION pp_migrator;

GRANT USAGE ON SCHEMA issuer   TO pp_issuer;
GRANT USAGE ON SCHEMA platform TO pp_platform;

ALTER DEFAULT PRIVILEGES FOR ROLE pp_migrator IN SCHEMA issuer
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO pp_issuer;
ALTER DEFAULT PRIVILEGES FOR ROLE pp_migrator IN SCHEMA platform
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO pp_platform;

REVOKE ALL ON SCHEMA public FROM PUBLIC;
-- The audit_log REVOKE UPDATE, DELETE statements run in the migrations that create those tables.
-- drizzle-kit migrate creates its bookkeeping schema `drizzle` (DV-19). Runtime roles get no access to it.
GRANT CREATE ON DATABASE proofpass TO pp_migrator;
