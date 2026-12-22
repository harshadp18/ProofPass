import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./src/db/migrations",
  dbCredentials: { url: process.env.DATABASE_URL_MIGRATOR ?? "" },
  // Outside the app schema, so the runtime roles have no access to it.
  migrations: { schema: "drizzle", table: "platform_migrations" },
});
