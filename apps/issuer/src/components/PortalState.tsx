import { messageOf } from "@/lib/api-client";
import { AlertIcon } from "./IssuerPrimitives";

/** An API error, in the look of the notices on the issue page. */
export function ErrorNotice({ error }: { error: unknown }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-[8px] border border-bad/25 bg-bad/8 p-3.5 text-[13.5px] text-bad"
    >
      <AlertIcon size={17} className="mt-0.5" />
      <span>{messageOf(error)}</span>
    </div>
  );
}

/** Loading and error state of portal data. */
export function PortalState({ error }: { error: unknown }) {
  if (error) return <ErrorNotice error={error} />;
  return <p className="py-6 text-[14px] text-muted">Loading…</p>;
}
