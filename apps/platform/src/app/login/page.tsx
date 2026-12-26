import { isWalletSyncEnabled } from "@/lib/features";
import type { Metadata } from "next";
import { AuthFrame } from "@/components/AuthFrame";
import { Card, LinkButton } from "@/components/ui";
import { issuerPortals } from "@/server/portals";

export const metadata: Metadata = { title: "Log in or sign up — ProofPass" };

interface Entry {
  name: string;
  description: string;
  login: string;
  signup: string;
}

function Actions({ entry, main }: { entry: Entry; main?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:w-[212px] sm:shrink-0">
      <LinkButton href={entry.login} variant={main ? "primary" : "obsidian"} aria-label={`Log in: ${entry.name}`}>
        Log in
      </LinkButton>
      <LinkButton href={entry.signup} variant="secondary" aria-label={`Sign up: ${entry.name}`}>
        Sign up
      </LinkButton>
    </div>
  );
}

const ROW = "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between";

/** One place to log in or sign up. The order is fixed: user, verifier, admin, issuers (DV-63). */
export default function LoginHubPage() {
  const issuers: Entry[] = issuerPortals().map(({ name, description, origin }) => ({
    name,
    description,
    login: `${origin}/login`,
    signup: `${origin}/signup`,
  }));
  const portals: { role: string; entries: Entry[] }[] = [
    {
      role: "Verifier",
      entries: [
        {
          name: "Verifier portal",
          description: "For organisations that ask for a proof and check it.",
          login: "/verify/login",
          signup: "/verify/signup",
        },
      ],
    },
    {
      role: "Admin",
      entries: [
        {
          name: "Admin portal",
          description: "For the ProofPass team. Sign-up needs an access code.",
          login: "/admin/login",
          signup: "/admin/signup",
        },
      ],
    },
    { role: "Issuer", entries: issuers },
  ];

  return (
    <AuthFrame>
      <div className="w-full max-w-[640px]">
        <h1 className="font-display text-[32px] font-bold leading-[36px] tracking-[-0.02em] text-ink">
          Log in or sign up
        </h1>
        <p className="mt-1.5 text-[14px] text-ink/85">Choose what you want to open.</p>

        <Card surface="glass" padded="xl" className="mt-5">
          <h2 className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em] text-accent">
            User (Wallet)
          </h2>
          <p className="mt-2 font-display text-[20px] font-semibold text-ink">Your wallet</p>
          <p className="mt-1 text-[14px] text-muted">
            {isWalletSyncEnabled()
              ? "For everybody who holds credentials. Encrypted with your passphrase. ProofPass cannot read it."
              : "For everybody who holds credentials. It is encrypted and stays on your device."}
          </p>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <LinkButton href="/wallet/unlock" size="lg" fullWidth aria-label="Log in: Wallet">
                Log in
              </LinkButton>
              <p className="mt-1.5 text-center text-[12.5px] text-muted">Unlock an existing wallet</p>
            </div>
            <div>
              <LinkButton href="/wallet/setup?mode=signup" variant="secondary" size="lg" fullWidth aria-label="Sign up: Wallet">
                Sign up
              </LinkButton>
              <p className="mt-1.5 text-center text-[12.5px] text-muted">Create a new wallet</p>
            </div>
          </div>
        </Card>

        {portals.map(({ role, entries }) => (
          <Card key={role} surface="glass" padded="lg" className="mt-3">
            <h2 className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">
              {role}
            </h2>
            {role === "Issuer" && (
              <p className="mt-1 text-[13px] text-muted">
                For institutions that sign credentials. Sign-up needs an access code.
              </p>
            )}
            {entries.map((entry) => (
              <div key={entry.login} className={`mt-2.5 ${ROW}`}>
                <div className="min-w-0">
                  <p className="font-display text-[16px] font-semibold text-ink">{entry.name}</p>
                  <p className="mt-0.5 text-[13px] text-muted">{entry.description}</p>
                </div>
                <Actions entry={entry} />
              </div>
            ))}
          </Card>
        ))}
      </div>
    </AuthFrame>
  );
}
