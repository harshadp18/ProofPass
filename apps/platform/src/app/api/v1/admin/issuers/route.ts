import { RegisterIssuerRequest } from "@proofpass/core/api/platform";
import { requirePlatformAdmin } from "@/server/auth";
import { readJson, route } from "@/server/http";
import { listIssuers, registerIssuer } from "@/server/issuers";

/** Waits up to 60 seconds for the confirmation. */
export const maxDuration = 90;

export const GET = route({ origin: "own" }, async ({ req }) => {
  await requirePlatformAdmin(req);
  return Response.json(await listIssuers());
});

export const POST = route({ origin: "own" }, async ({ req }) => {
  const admin = await requirePlatformAdmin(req);
  const issuer = await registerIssuer(admin.id, await readJson(req, RegisterIssuerRequest));
  return Response.json(issuer, { status: 201 });
});
