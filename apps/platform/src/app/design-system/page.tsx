"use client";

import { useState } from "react";
import {
  Banner,
  Button,
  Card,
  ConfirmDialog,
  Countdown,
  Details,
  EmptyState,
  Field,
  LinkButton,
  Pill,
  QrCode,
  SegmentedControl,
  SelectField,
  StepRail,
  Toast,
  Toggle,
  TopNav,
} from "@/components/ui";
import { InboxIcon } from "@/components/ui/icons";

const TOKENS = [
  { name: "Obsidian ink", varName: "--color-ink", hex: "#1a1a1a", bg: "bg-ink text-white" },
  { name: "Warm paper", varName: "--color-bg", hex: "#f6f6f4", bg: "bg-bg text-ink border border-line/12" },
  { name: "White", varName: "--color-card", hex: "#ffffff", bg: "bg-card text-ink border border-line/12" },
  { name: "Muted ink", varName: "--color-muted", hex: "#555555", bg: "bg-muted text-white" },
  { name: "Electric cobalt", varName: "--color-accent", hex: "#2f5bea", bg: "bg-accent text-white" },
];

export default function DesignSystemSpecimenPage() {
  const [toggleOff, setToggleOff] = useState(false);
  const [toggleOn, setToggleOn] = useState(true);
  const [segment, setSegment] = useState<"camera" | "upload" | "paste">("upload");
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [expiresAt] = useState(() => Date.now() + 272_000);
  const [urgentExpiresAt] = useState(() => Date.now() + 47_000);

  return (
    <div className="min-h-dvh bg-bg text-ink pb-20">
      <TopNav
        variant="portal"
        wordmark="ProofPass · Design System"
        wordmarkHref="/"
        links={[
          { href: "/design-system", label: "Tokens & Controls", active: true },
          { href: "/", label: "Landing" },
        ]}
        rightSlot={
          <LinkButton href="/" variant="secondary">
            Back home
          </LinkButton>
        }
      />

      <main className="mx-auto max-w-5xl px-4 md:px-6 py-10 flex flex-col gap-12">
        <header className="flex flex-col gap-2">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
            ProofPass · Design System Specimen · Light Mode Only
          </p>
          <h1 className="font-display text-[32px] font-bold leading-[36px] tracking-[-0.02em] text-ink">
            Controls &amp; trust objects.
          </h1>
          <p className="max-w-xl text-[15px] leading-[22px] text-muted">
            Internal QA specimen verifying every shared component against A-design-system wireframes. Glass is only for non-data surfaces; all data, warnings, and statuses sit on solid white.
          </p>
        </header>

        {/* 01 Palette */}
        <section className="flex flex-col gap-4">
          <h2 className="font-display text-[17px] font-semibold text-ink">01 — Palette</h2>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {TOKENS.map((t) => (
              <div key={t.varName} className="overflow-hidden rounded-[12px] border border-line/12 bg-card">
                <div className={`h-20 p-3 font-mono text-[11px] flex items-end ${t.bg}`}>
                  {t.hex}
                </div>
                <div className="p-3">
                  <p className="text-[13px] font-semibold text-ink">{t.name}</p>
                  <p className="font-mono text-[10px] uppercase text-muted mt-0.5">{t.varName}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 02 Buttons */}
        <section className="flex flex-col gap-4">
          <h2 className="font-display text-[17px] font-semibold text-ink">02 — Buttons</h2>
          <Card surface="solid" padded="lg" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary">Approve</Button>
              <Button variant="obsidian">Login</Button>
              <Button variant="secondary">Decline</Button>
              <Button variant="danger">Revoke</Button>
              <Button variant="primary" loading>Approve</Button>
              <Button variant="secondary" disabled>Disabled</Button>
              <Button variant="obsidian" shape="pill">Login / Signup</Button>
              <Button variant="primary" shape="pill" onClick={() => setToastMsg("Link copied")}>
                Show toast
              </Button>
              <Button variant="danger" onClick={() => setDialogOpen(true)}>
                Open ConfirmDialog
              </Button>
            </div>
          </Card>
        </section>

        {/* 03 Fields & Select */}
        <section className="flex flex-col gap-4">
          <h2 className="font-display text-[17px] font-semibold text-ink">03 — Fields &amp; Select</h2>
          <Card surface="solid" padded="lg" className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <Field
              label="Passphrase"
              type="password"
              helper="Use at least 12 characters. A short sentence works well."
              placeholder="Enter passphrase"
            />
            <Field
              label="Email"
              type="email"
              defaultValue="ops@acme-careers.example"
            />
            <Field
              label="Repeat passphrase"
              defaultValue="correct horse"
              error="Passphrases do not match."
            />
            <Field
              label="Issuer origin"
              defaultValue="https://demo-college.example"
              className="font-mono text-[13px]"
            />
            <SelectField
              label="Reason"
              defaultValue="left"
              options={[
                { value: "left", label: "Left the institution" },
                { value: "mistake", label: "Issued in error" },
                { value: "compromised", label: "Key compromised" },
              ]}
            />
            <Field
              label="Paste the link"
              placeholder="https://..."
              rightSlot={<Button variant="obsidian">Open</Button>}
            />
          </Card>
        </section>

        {/* 04 Pills, SegmentedControl, Toggle */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card surface="solid" padded="lg" className="flex flex-col gap-4">
            <h2 className="font-display text-[17px] font-semibold text-ink">04 — Pills &amp; SegmentedControl</h2>
            <div className="flex flex-wrap gap-2">
              <Pill tone="neutral">Stored</Pill>
              <Pill tone="warn">Expired</Pill>
              <Pill tone="ok">Verified</Pill>
              <Pill tone="ok">Passed</Pill>
              <Pill tone="warn">Incomplete</Pill>
              <Pill tone="bad">Rejected</Pill>
              <Pill tone="bad">Failed</Pill>
              <Pill tone="neutral">Not reached</Pill>
              <Pill tone="ok">Verified domain</Pill>
              <Pill tone="accent" dot>Pending</Pill>
              <Pill tone="obsidian">02 Stored</Pill>
            </div>
            <SegmentedControl
              ariaLabel="Scanner input mode"
              value={segment}
              onChange={setSegment}
              options={[
                { value: "camera", label: "Camera" },
                { value: "upload", label: "Upload photo" },
                { value: "paste", label: "Paste link" },
              ]}
            />
          </Card>

          <Card surface="solid" padded="lg" className="flex flex-col divide-y divide-line/10">
            <h2 className="font-display text-[17px] font-semibold text-ink pb-3">05 — Switches</h2>
            <Toggle label="Institution name" checked={toggleOff} onChange={setToggleOff} />
            <Toggle label="Programme" checked={toggleOn} onChange={setToggleOn} />
            <Toggle label="Current student" checked={true} required onChange={() => {}} />
          </Card>
        </section>

        {/* 06 Banners & Countdown */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="flex flex-col gap-3">
            <Banner tone="info">Your browser may clear wallet data. Keep your recovery notes safe.</Banner>
            <Banner tone="ok">Credential added</Banner>
            <Banner tone="warn">Camera blocked. Paste the link instead.</Banner>
            <Banner tone="bad">The blockchain could not be reached. Nothing was changed. Try again.</Banner>
          </div>
          <Card surface="solid" padded="lg" className="flex flex-col justify-between gap-6">
            <div className="flex flex-col gap-4">
              <Countdown expiresAt={expiresAt} />
              <Countdown expiresAt={urgentExpiresAt} />
            </div>
            <Details summary="Technical details">
              <p className="font-mono text-[12px]">
                kid: dce-2026-01 · tx: 0x8e1d…b07a
              </p>
            </Details>
          </Card>
        </section>

        {/* 07 QR Code & EmptyState */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
          <Card surface="solid" padded="lg" className="flex flex-col sm:flex-row items-center gap-5">
            <QrCode value="https://proofpass-platform.example/wallet/r/7Hq2xLm9PvR4tKc8NwY3bA" size={160} />
            <div className="flex flex-1 flex-col gap-2 min-w-0 w-full">
              <Countdown expiresAt={expiresAt} label="Expires in" />
              <p className="font-mono text-[12px] leading-[18px] text-muted break-all">
                https://proofpass-platform.example/wallet/r/7Hq2xLm9PvR4tKc8NwY3bA
              </p>
              <p className="text-[13px] text-muted">
                Solid white quiet zone. EC level M, margin 2. Never animated.
              </p>
            </div>
          </Card>

          <EmptyState
            icon={<InboxIcon size={20} />}
            title="No credentials yet"
            description="Open the invite link from your college, employer or community."
            action={<Button variant="secondary">Paste invite link</Button>}
          />
        </section>

        {/* 08 StepRail */}
        <section className="flex flex-col gap-5">
          <h2 className="font-display text-[17px] font-semibold text-ink">08 — Step rail</h2>
          <StepRail
            steps={[
              { index: "01", title: "Issue", description: "Institution signs a credential.", meta: "SD-JWT VC" },
              { index: "02", title: "Vault", description: "Encrypted on your device.", meta: "AES-256-GCM" },
              { index: "03", title: "Consent", description: "Choose optional claims.", meta: "Selective disclosure", active: true },
              { index: "04", title: "Verify", description: "Checked in seconds.", meta: "8 checks" },
            ]}
          />
        </section>
      </main>

      <Toast message={toastMsg} onDismiss={() => setToastMsg(null)} />

      <ConfirmDialog
        open={dialogOpen}
        title="Reset wallet"
        description="This deletes your wallet and every credential on this device. This cannot be undone."
        confirmWord="DELETE"
        confirmLabel="Reset wallet"
        onCancel={() => setDialogOpen(false)}
        onConfirm={() => {
          setDialogOpen(false);
          setToastMsg("Dialog confirmed");
        }}
      />
    </div>
  );
}
