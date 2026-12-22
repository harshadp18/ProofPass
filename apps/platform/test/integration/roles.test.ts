import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { urlFor } from "./test-env";

const sql = postgres(urlFor("pp_platform"), { max: 1 });
afterAll(() => sql.end());

const DENIED = "42501"; // insufficient_privilege
const codeOf = (q: string) =>
  sql.unsafe(q).then(
    () => "allowed",
    (e: { code?: string }) => e.code,
  );

describe("TP-27 runtime role pp_platform", () => {
  it("cannot create tables", async () => {
    expect(await codeOf("CREATE TABLE platform.x (id int)")).toBe(DENIED);
    expect(await codeOf("CREATE TABLE public.x (id int)")).toBe(DENIED);
  });
  it("cannot read the other schema", async () => {
    for (const table of ["admins", "members", "signing_keys", "credentials"])
      expect(await codeOf(`SELECT * FROM issuer.${table}`)).toBe(DENIED);
  });
  it("cannot change the audit log, only add to it", async () => {
    expect(await codeOf("UPDATE platform.audit_log SET target = 'x'")).toBe(DENIED);
    expect(await codeOf("DELETE FROM platform.audit_log")).toBe(DENIED);
    expect(await codeOf("INSERT INTO platform.audit_log (action) VALUES ('LOGIN')")).toBe("allowed");
  });
});
