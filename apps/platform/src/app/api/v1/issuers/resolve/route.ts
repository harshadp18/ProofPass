import { IssuerResolveQuery } from "@proofpass/core/api/platform";
import { parseQuery, route } from "@/server/http";
import { resolveIssuer } from "@/server/issuers";

export const GET = route({ origin: "none" }, async ({ url }) =>
  Response.json(await resolveIssuer(parseQuery(IssuerResolveQuery, url).origin)),
);
