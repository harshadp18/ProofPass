import { PolicyQuery } from "@proofpass/core/api/platform";
import { parseQuery, route } from "@/server/http";
import { getPolicy } from "@/server/policies";

/** Public: the wallet compares the policy with the request. */
export const GET = route<{ id: string }>({ origin: "none" }, async ({ url, params }) =>
  Response.json(await getPolicy(params.id, parseQuery(PolicyQuery, url).version)),
);
