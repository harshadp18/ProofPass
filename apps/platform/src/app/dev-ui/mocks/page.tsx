import Link from "next/link";
import { Card, Pill, TopNav } from "@/components/ui";
import { MOCK_SCENARIO_LIST } from "@/lib/mocks";

export default function DevMockIndexPage() {
  return (
    <div className="min-h-dvh bg-bg text-ink">
      <TopNav
        variant="portal"
        wordmark="ProofPass · Mock Scenarios"
        wordmarkHref="/"
        links={[
          { href: "/dev-ui/mocks", label: "Mocks", active: true },
          { href: "/wallet", label: "Wallet" },
          { href: "/verify", label: "Verify" },
          { href: "/admin", label: "Admin" },
        ]}
      />

      <main className="mx-auto max-w-5xl px-4 py-8 md:px-6 flex flex-col gap-6">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
            Dev UI · Mock Mode
          </p>
          <h1 className="mt-1 font-display text-[28px] font-bold leading-[34px] text-ink">
            Mock scenario switcher
          </h1>
          <p className="mt-1 text-[14.5px] text-muted">
            Jump directly to any `?mock=` state across Wallet, Verifier, Admin, Issuer (`:3001`), and Demo Cinema (`:3002`).
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {MOCK_SCENARIO_LIST.map((item) => (
            <Link key={item.key} href={item.route} className="block">
              <Card surface="solid" padded="md" interactive className="h-full flex flex-col gap-2">
                <Pill tone="neutral" size="sm" className="w-fit">
                  {item.key}
                </Pill>
                <p className="text-[14.5px] font-semibold text-ink">{item.label}</p>
                <p className="mt-auto font-mono text-[11.5px] text-muted truncate">
                  {item.route}
                </p>
              </Card>
            </Link>
          ))}
        </div>
      </main>
    </div>
  );
}
