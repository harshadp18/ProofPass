import { env } from "@/env";
import { errorResponse } from "@/server/http";
import { listPublicKeys } from "@/server/keys";
import { log } from "@/server/log";

export const dynamic = "force-dynamic";

/** Issuer metadata (SPEC §5.8). COMPROMISED keys are never listed. */
export async function GET(req: Request): Promise<Response> {
  try {
    const keys = await listPublicKeys(["ACTIVE", "RETIRED"]);
    if (keys.length === 0) {
      log.error("metadata_without_keys");
      return Response.json(
        { error: { code: "INTERNAL", message: "The issuer is not set up yet." } },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    return Response.json(
      {
        issuer: env().ISSUER_ORIGIN,
        jwks: {
          keys: keys.map(({ kid, publicJwk: { kty, crv, x, y } }) => ({
            kty,
            crv,
            x,
            y,
            kid,
            use: "sig",
            alg: "ES256",
          })),
        },
      },
      { headers: { "Cache-Control": "public, max-age=60" } },
    );
  } catch (e) {
    return errorResponse(e, req);
  }
}
