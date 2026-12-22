import { messageOf } from "@/lib/api-client";
import { Banner, Spinner } from "./ui";

/** Loading and error state of portal data. */
export function PortalState({ error }: { error: unknown }) {
  if (error) return <Banner tone="bad">{messageOf(error)}</Banner>;
  return (
    <div className="flex items-center gap-3 py-6 text-[14px] text-muted">
      <Spinner size="md" />
      <p>Loading…</p>
    </div>
  );
}
