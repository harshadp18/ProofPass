import { requireAdmin } from "@/server/auth";
import { route } from "@/server/http";
import { listKeys } from "@/server/keys";

export const GET = route({ origin: "own" }, async ({ req }) => {
  await requireAdmin(req);
  return Response.json(await listKeys());
});
