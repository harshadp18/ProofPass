/**
 * Creates a throw-away database with both schemas, as `scripts/db-init.sql` and the migrations do.
 * It never touches the development databases.
 */
import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { SUPERUSER_URL, TEST_DB, urlFor } from "./test-env";

const APPS = ["issuer", "platform"] as const;

export default async function setup() {
  const root = postgres(SUPERUSER_URL, { max: 1, onnotice: () => {} });
  await root.unsafe(`DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`);
  await root.unsafe(`CREATE DATABASE ${TEST_DB}`);
  await root.unsafe(`GRANT CREATE ON DATABASE ${TEST_DB} TO pp_migrator`);
  await root.end();

  const admin = postgres(SUPERUSER_URL.replace(/\/[^/]*$/, `/${TEST_DB}`), {
    max: 1,
    onnotice: () => {},
  });
  await admin.unsafe("CREATE EXTENSION IF NOT EXISTS pgcrypto; REVOKE ALL ON SCHEMA public FROM PUBLIC;");
  for (const app of APPS) {
    await admin.unsafe(`
      CREATE SCHEMA ${app} AUTHORIZATION pp_migrator;
      GRANT USAGE ON SCHEMA ${app} TO pp_${app};
      ALTER DEFAULT PRIVILEGES FOR ROLE pp_migrator IN SCHEMA ${app}
        GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO pp_${app};`);
  }
  await admin.end();

  const migrator = postgres(urlFor("pp_migrator"), { max: 1, onnotice: () => {} });
  for (const app of APPS) {
    await migrate(drizzle(migrator), {
      migrationsFolder: resolve(import.meta.dirname, `../../../${app}/src/db/migrations`),
      migrationsSchema: "drizzle",
      migrationsTable: `${app}_migrations`,
    });
  }
  await migrator.end();
}
