/**
 * Replaces VerifierBadge for requests of the browser extension (SPEC §9.29.6): the site did not ask
 * and does not receive the proof, so nothing here says that its domain is verified.
 */
export function ExtensionBadge({ site }: { site: string }) {
  return (
    <div className="rounded-[12px] border border-line/12 bg-bg p-4">
      <p className="font-display text-[17px] font-semibold leading-[22px] text-ink">
        ProofPass Extension, for use on <span className="break-all">{site}</span>
      </p>
      <p className="mt-1 text-[13px] leading-[19px] text-muted">
        {site} did not ask for this proof and does not receive it.
      </p>
    </div>
  );
}
