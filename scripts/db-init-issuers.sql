-- ProofPass v4.2 (Phase 0b, D-19): databases for the Employer and Community issuer deployments.
-- Mounted as 02-issuers.sql; runs after 01-init.sql, so the roles already exist.
CREATE DATABASE proofpass_corp OWNER postgres;
CREATE DATABASE proofpass_club OWNER postgres;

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
