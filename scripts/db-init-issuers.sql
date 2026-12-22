-- ProofPass v5.0 (D-19, D-26): databases for the Document Bridge (M3) and the T2 issuers (Employer, Community).
-- Mounted as 02-issuers.sql; runs after 01-init.sql, so the roles already exist.
CREATE DATABASE proofpass_bridge OWNER postgres;
CREATE DATABASE proofpass_corp OWNER postgres;
CREATE DATABASE proofpass_club OWNER postgres;

\connect proofpass_bridge
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA issuer AUTHORIZATION pp_migrator;
GRANT USAGE ON SCHEMA issuer TO pp_issuer;
ALTER DEFAULT PRIVILEGES FOR ROLE pp_migrator IN SCHEMA issuer
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO pp_issuer;
REVOKE ALL ON SCHEMA public FROM PUBLIC;

\connect proofpass_corp
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA issuer AUTHORIZATION pp_migrator;
GRANT USAGE ON SCHEMA issuer TO pp_issuer;
ALTER DEFAULT PRIVILEGES FOR ROLE pp_migrator IN SCHEMA issuer
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO pp_issuer;
REVOKE ALL ON SCHEMA public FROM PUBLIC;

\connect proofpass_club
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA issuer AUTHORIZATION pp_migrator;
GRANT USAGE ON SCHEMA issuer TO pp_issuer;
ALTER DEFAULT PRIVILEGES FOR ROLE pp_migrator IN SCHEMA issuer
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO pp_issuer;
REVOKE ALL ON SCHEMA public FROM PUBLIC;

-- As in db-init.sql (DV-19).
GRANT CREATE ON DATABASE proofpass_bridge TO pp_migrator;
GRANT CREATE ON DATABASE proofpass_corp TO pp_migrator;
GRANT CREATE ON DATABASE proofpass_club TO pp_migrator;
