import { IssuerPreviewRequest } from "@proofpass/core/api/platform";
import { requirePlatformAdmin } from "@/server/auth";
import { readJson, route } from "@/server/http";
import { previewIssuer } from "@/server/issuers";

export const POST = route({ origin: "own" }, async ({ req }) => {
  await requirePlatformAdmin(req);
  const { origin } = await readJson(req, IssuerPreviewRequest);
  return Response.json(await previewIssuer(origin));
});
