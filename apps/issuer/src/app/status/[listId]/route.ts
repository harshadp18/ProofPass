import { STATUS_LIST_MEDIA_TYPE, Uuid } from "@proofpass/core";
import { ApiError, PUBLIC_NOT_AT_EDGE, route } from "@/server/http";
import { currentStatusToken } from "@/server/status-lists";

/** Status list token (SPEC §8.1.6). */
export const GET = route<{ listId: string }>({ origin: "none" }, async ({ params }) => {
  const id = Uuid.safeParse(params.listId);
  const token = id.success ? await currentStatusToken(id.data) : null;
  if (!token) throw new ApiError("NOT_FOUND");
  return new Response(token, {
    headers: { "Content-Type": STATUS_LIST_MEDIA_TYPE, ...PUBLIC_NOT_AT_EDGE },
  });
});
