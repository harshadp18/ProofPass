import type { OpenRequest } from "./vault";

/** Requests that arrived or were opened here, each once, without expired and answered ones. */
export function mergeRequests(
  arrived: OpenRequest[],
  opened: OpenRequest[],
  answered: { requestId: string }[],
  now = Date.now(),
): OpenRequest[] {
  const byId = new Map([...opened, ...arrived].map((r) => [r.requestId, r]));
  for (const { requestId } of answered) byId.delete(requestId);
  return [...byId.values()]
    .filter((r) => Date.parse(r.expiresAt) > now)
    .sort((a, b) => b.openedAt.localeCompare(a.openedAt));
}
