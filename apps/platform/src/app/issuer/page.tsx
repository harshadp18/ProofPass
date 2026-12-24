import Link from "next/link";
import { isMockMode } from "@/lib/env";
import { isTier2Enabled } from "@/lib/features";
import { Card, LinkButton, Pill, TopNav } from "@/components/ui";
import { issuerPortals, partnerOrigin } from "@/server/portals";

export default function IssuerHubPage() {
  const portals = issuerPortals();
  const partner = partnerOrigin();
  return (
    <div className="min-h-dvh bg-bg text-ink">
      <TopNav
        variant="portal"
        wordmark="ProofPass Issuer"
        wordmarkHref="/"
        links={[
          { href: "/issuer", label: "Issuer Portal", active: true },
          ...(isMockMode ? [{ href: "/dev-ui/mocks", label: "Mocks" }] : []),
        ]}
      />
      <main className="mx-auto max-w-4xl px-4 py-10 md:px-6 flex flex-col gap-6">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
            Standalone apps
          </p>
          <h1 className="mt-1 font-display text-[28px] font-bold leading-[34px] text-ink">
            Issuer Portal
          </h1>
          <p className="mt-1.5 text-[15px] text-muted">
            One codebase dynamically switches copy, ID labels, and credential types across Colleges, Employers, and Communities.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {portals.map((item) => (
            <Card key={item.kind} surface="solid" padded="lg" className="flex flex-col gap-3">
              <Pill tone="neutral" size="sm" className="w-fit">{item.kind}</Pill>
              <h2 className="font-display text-[17px] font-semibold text-ink">{item.name}</h2>
              <p className="text-[13.5px] text-muted">{item.description}</p>
              <a
                href={`${item.origin}/login`}
                className="mt-auto inline-flex min-h-[44px] items-center justify-center rounded-[8px] bg-accent px-4 text-[13.5px] font-semibold text-white hover:brightness-95"
              >
                Open {item.kind.toLowerCase()}
              </a>
            </Card>
          ))}
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          {isTier2Enabled() && portals[0] && (
            <a
              href={`${portals[0].origin}/d/doc-dce-deg-2026`}
              className="inline-flex min-h-[44px] items-center rounded-[8px] border border-line/18 bg-card px-4 text-[14px] font-medium text-ink hover:border-line/40"
            >
              Public paper check (/d/doc-dce-deg-2026)
            </a>
          )}
          {partner && (
            <a
              href={partner}
              className="inline-flex min-h-[44px] items-center rounded-[8px] border border-line/18 bg-card px-4 text-[14px] font-medium text-ink hover:border-line/40"
            >
              Demo Cinema Partner
            </a>
          )}
          <LinkButton href="/" variant="ghost">
            Back to home
          </LinkButton>
          {isMockMode && (
            <Link href="/dev-ui/mocks" className="inline-flex min-h-[44px] items-center px-2 text-[14px] font-medium text-accent underline underline-offset-4">
              View all mock scenarios
            </Link>
          )}
        </div>
      </main>
    </div>
  );
}
