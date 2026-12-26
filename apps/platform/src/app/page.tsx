import { isTier2Enabled, isWalletSyncEnabled } from "@/lib/features";
import Link from "next/link";
import { Backdrop } from "@/components/Backdrop";
import { StepRail } from "@/components/ui";
import type { StepItem } from "@/components/ui";
import { ArrowRightIcon, BrandMark, ChevronDownIcon, UserIcon } from "@/components/ui/icons";

const keeping = isWalletSyncEnabled()
  ? "You keep it in your wallet. Encrypted with your passphrase. ProofPass cannot read it."
  : "You keep it encrypted on your own device.";

const ABOUT_PILLARS = [
  {
    index: "01",
    title: "Zero server tracking",
    description: isWalletSyncEnabled()
      ? "ProofPass servers cannot read what you shared. Every receipt is encrypted before it leaves your device."
      : "ProofPass servers do not keep a list of what you shared. Every receipt lives only on your device.",
  },
  {
    index: "02",
    title: "Selective disclosure",
    description:
      "Each proof carries only the claims the verifier's stated purpose allows. Everything else stays sealed in your wallet.",
  },
  {
    index: "03",
    title: "Base Sepolia issuer trust",
    description:
      "Colleges, employers, communities and their signing keys are registered on Base Sepolia, so any verifier can check who signed.",
  },
] as const;

const JOURNEY_STEPS: StepItem[] = [
  {
    index: "01",
    title: "Issue",
    description: "An institution signs a tamper-proof credential.",
    meta: "SD-JWT VC · ES256",
  },
  {
    index: "02",
    title: "Vault",
    description: "Stored encrypted on the holder's device.",
    meta: "AES-GCM · PBKDF2 600K",
  },
  {
    index: "03",
    title: "Consent",
    description: "Share only required claims; hide the rest.",
    meta: "Selective disclosure",
    active: true,
  },
  {
    index: "04",
    title: "Verify",
    description: "Instant cryptographic & onchain check.",
    meta: "8 checks · Base Sepolia",
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-dvh bg-bg text-ink overflow-x-clip">
      {/* HERO — Exact match to ./pngs/B-landing/page-1.png (desktop) and page-2.png (mobile) */}
      <section className="relative h-dvh min-h-[680px] max-h-[1080px] w-full overflow-hidden flex flex-col">
        <Backdrop variant="hero" position="absolute" />

        {/* Full-width transparent top header */}
        <header className="relative z-20 mx-auto flex h-[76px] md:h-[84px] w-full max-w-[1440px] items-center justify-between px-5 md:px-10 lg:px-12">
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center gap-2.5 text-[13px] font-bold uppercase tracking-[0.12em] text-ink"
          >
            <BrandMark size={19} className="text-ink" />
            <span>ProofPass</span>
          </Link>

          <nav aria-label="Primary" className="flex items-center gap-2 md:gap-7">
            <Link
              href="/wallet"
              className="hidden md:inline-flex min-h-[44px] items-center px-1 text-[13.5px] font-medium text-ink/90 transition-colors duration-150 hover:text-ink"
            >
              Wallet
            </Link>

            <details className="relative hidden md:block">
              <summary className="inline-flex min-h-[44px] cursor-pointer list-none items-center px-1 text-[13.5px] font-medium text-ink/90 transition-colors duration-150 hover:text-ink [&::-webkit-details-marker]:hidden">
                Portals
              </summary>
              <div className="absolute right-0 top-[calc(100%+4px)] z-30 w-56 rounded-[12px] border border-line/12 bg-card p-1.5 shadow-[0_14px_36px_rgb(26_26_26/0.14)] enter-soft">
                <Link
                  href="/verify"
                  className="flex min-h-[44px] items-center justify-between rounded-[8px] px-3 text-[13.5px] font-medium text-ink hover:bg-bg"
                >
                  <span>Verifier Portal</span>
                  <ArrowRightIcon size={14} className="text-muted" />
                </Link>
                <Link
                  href="/issuer"
                  className="flex min-h-[44px] items-center justify-between rounded-[8px] px-3 text-[13.5px] font-medium text-ink hover:bg-bg"
                >
                  <span>Issuer Portal</span>
                  <ArrowRightIcon size={14} className="text-muted" />
                </Link>
                <Link
                  href="/admin"
                  className="flex min-h-[44px] items-center justify-between rounded-[8px] px-3 text-[13.5px] font-medium text-ink hover:bg-bg"
                >
                  <span>Admin Portal</span>
                  <ArrowRightIcon size={14} className="text-muted" />
                </Link>
                {isTier2Enabled() && (
                  <Link
                    href="/wallet/scan"
                    className="flex min-h-[44px] items-center justify-between rounded-[8px] border-t border-line/10 mt-1 pt-1 px-3 text-[13.5px] font-medium text-accent hover:bg-bg"
                  >
                    <span>Check printed certificate</span>
                    <ArrowRightIcon size={14} />
                  </Link>
                )}
              </div>
            </details>

            <Link
              href="/login"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-ink px-5 md:px-6 text-[13.5px] font-semibold text-white shadow-[0_4px_14px_rgb(26_26_26/0.16)] transition-all duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-ink/88 active:scale-[0.98]"
            >
              <UserIcon size={14} inverted />
              <span>Login / Signup</span>
            </Link>
          </nav>
        </header>

        {/* Left-aligned editorial hero content — right half kept completely clear for hillside vault door */}
        <div className="relative z-10 mx-auto flex w-full max-w-[1440px] flex-1 flex-col justify-start md:pt-12 lg:justify-center lg:pt-0 px-5 pt-3 pb-6 md:px-10 md:pb-16 lg:px-12">
          <div className="max-w-[580px]">
            {/* Tracked uppercase monospace eyebrow */}
            <p className="font-mono text-[10.5px] md:text-[11.5px] font-semibold uppercase tracking-[0.11em] leading-[16px] text-ink/85">
              <span className="md:hidden">Verifiable credentials</span>
              <span className="hidden md:inline">Privacy-preserving verifiable credentials</span>
            </p>

            {/* Tight-leading Instrument Serif headline */}
            <h1 className="mt-3 md:mt-5 font-serif text-[42px] font-normal leading-[1.03] tracking-[-0.02em] text-ink sm:text-[52px] md:text-[68px] md:leading-[0.98] lg:text-[82px] xl:text-[88px] xl:leading-[0.96]">
              Prove <em className="italic">a fact,</em>
              <br />
              not your whole
              <br />
              document.
            </h1>

            {/* Crisp 2-line multi-issuer sub-copy */}
            <p className="mt-4 md:mt-6 max-w-[400px] lg:max-w-[450px] text-[15px] leading-[1.48] text-ink/90 md:text-[16.5px] lg:text-[17px] md:leading-[1.48]">
              Colleges, employers and communities sign your credentials. Share only the one fact asked for — verified in seconds.
            </p>

            {/* Single floating glass/white pill bar — desktop horizontal pill */}
            <div className="mt-7 md:mt-9 hidden md:inline-flex items-center rounded-full border border-white/85 bg-white/82 p-1.5 pr-3 shadow-[inset_0_1px_0_rgb(255_255_255/0.95),0_12px_36px_rgb(26_26_26/0.10)] backdrop-blur-[20px]">
              <Link
                href="/wallet"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-accent px-5 text-[14px] font-semibold text-white shadow-[0_2px_10px_rgb(47_91_234/0.25)] transition-all duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:brightness-95 active:scale-[0.98] whitespace-nowrap"
              >
                <BrandMark size={16} className="text-white" />
                <span>Open Wallet</span>
              </Link>
              <Link
                href="/verify"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-4 text-[14px] font-semibold text-ink transition-colors duration-150 hover:text-accent whitespace-nowrap"
              >
                <span>Verify a Proof</span>
                <ArrowRightIcon size={14} />
              </Link>
              <Link
                href="/issuer"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-4 text-[14px] font-semibold text-ink transition-colors duration-150 hover:text-accent whitespace-nowrap"
              >
                <span>Issuer Portal</span>
                <ArrowRightIcon size={14} />
              </Link>
            </div>

            {/* Single floating glass/white action card — mobile match to ./pngs/B-landing/page-2.png */}
            <div className="mt-6 md:hidden rounded-[22px] border border-white/85 bg-white/82 p-2.5 shadow-[inset_0_1px_0_rgb(255_255_255/0.95),0_12px_36px_rgb(26_26_26/0.10)] backdrop-blur-[20px]">
              <Link
                href="/wallet"
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-accent px-5 text-[14.5px] font-semibold text-white shadow-[0_2px_10px_rgb(47_91_234/0.25)] transition-all duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98]"
              >
                <BrandMark size={16} className="text-white" />
                <span>Open Wallet</span>
              </Link>
              <div className="mt-1.5 grid grid-cols-2 divide-x divide-ink/12">
                <Link
                  href="/verify"
                  className="flex min-h-[44px] items-center justify-center text-[13.5px] font-semibold text-ink transition-colors hover:text-accent"
                >
                  Verify a Proof
                </Link>
                <Link
                  href="/issuer"
                  className="flex min-h-[44px] items-center justify-center text-[13.5px] font-semibold text-ink transition-colors hover:text-accent"
                >
                  Issuer Portal
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Feather-soft bottom readability mist over textured grass for metadata bar */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 z-[5] h-32 bg-gradient-to-t from-[#f6f6f4]/72 via-[#f6f6f4]/30 to-transparent"
        />

        {/* Minimal bottom bar */}
        <div className="relative z-10 mx-auto flex w-full max-w-[1440px] items-center justify-between gap-4 px-5 pb-4 md:px-10 md:pb-6 lg:px-12">
          <a
            href="#about"
            className="inline-flex min-h-[44px] items-center gap-1.5 font-mono text-[12px] md:text-[12.5px] font-bold uppercase tracking-[0.08em] text-[#0a0a0a] transition-opacity hover:opacity-75 [text-shadow:0_1px_12px_rgba(255,255,255,0.95)]"
          >
            <ChevronDownIcon size={16} className="text-[#0a0a0a] [stroke-width:2.75]" />
            <span>About us</span>
          </a>
          <p className="font-mono text-[12px] md:text-[12.5px] font-bold uppercase tracking-[0.08em] text-[#0a0a0a] num [text-shadow:0_1px_12px_rgba(255,255,255,0.95)]">
            Vault N° 01
            <span className="hidden md:inline"> · Held by you</span>
          </p>
        </div>
      </section>

      {/* 01 — ABOUT US (Obsidian editorial band matching ./pngs/B-landing/) */}
      <section id="about" className="bg-ink text-white">
        <div className="mx-auto max-w-[1440px] px-5 py-16 md:px-10 md:py-24 lg:px-12 lg:py-28">
          <div className="grid grid-cols-1 gap-12 md:grid-cols-12 md:gap-10">
            <div className="md:col-span-6">
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em] text-white/55 num">
                01 — About us
              </p>
              <h2 className="mt-3 font-serif text-[46px] font-normal leading-[1.04] tracking-[-0.02em] text-white md:text-[56px]">
                About us
              </h2>
              <p className="mt-5 max-w-[440px] font-serif text-[27px] font-normal italic leading-[1.2] tracking-[-0.01em] text-white/95 md:text-[31px]">
                A credential should answer one question — and keep everything else to itself.
              </p>
            </div>

            <div className="md:col-span-6">
              <p className="max-w-[520px] text-[15.5px] leading-[1.58] text-white/85 md:text-[16px]">
                ProofPass is a privacy-preserving credential wallet for everyone. Your college, employer or community signs what it knows. {keeping} When a company, event or shop asks, you prove one fact — and nothing more.
              </p>

              <ol className="mt-10 divide-y divide-white/15 border-t border-white/15">
                {ABOUT_PILLARS.map((item) => (
                  <li key={item.index} className="grid grid-cols-[44px_1fr] gap-4 py-6">
                    <span className="pt-0.5 font-mono text-[11px] font-medium text-white/50 num">
                      {item.index}
                    </span>
                    <div>
                      <h3 className="text-[15.5px] font-semibold leading-[22px] text-white">
                        {item.title}
                      </h3>
                      <p className="mt-1 max-w-[460px] text-[14px] leading-[21px] text-white/65">
                        {item.description}
                      </p>
                    </div>
                  </li>
                ))}
                <li className="grid grid-cols-[44px_1fr] gap-4 py-6">
                  <span className="pt-0.5 font-mono text-[11px] font-medium text-white/50 num">
                    04
                  </span>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-[15.5px] font-semibold leading-[22px] text-white">
                        Printed certificates
                      </h3>
                      <p className="mt-1 max-w-[400px] text-[14px] leading-[21px] text-white/65">
                        Check a paper ProofPass certificate and add it to your wallet by camera or photo.
                      </p>
                    </div>
                    {isTier2Enabled() && (
                      <Link
                        href="/wallet/scan"
                        className="inline-flex min-h-[44px] items-center gap-1.5 text-[13.5px] font-semibold text-white transition-colors hover:text-white/75"
                      >
                        <span>Check certificate</span>
                        <ArrowRightIcon size={14} />
                      </Link>
                    )}
                  </div>
                </li>
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* 02 — HOW IT WORKS (Warm paper band + Step rail matching ./pngs/B-landing/) */}
      <section className="bg-bg text-ink">
        <div className="mx-auto max-w-[1440px] px-5 py-16 md:px-10 md:py-24 lg:px-12 lg:py-28">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted num">
                02 — How it works
              </p>
              <h2 className="mt-3 font-serif text-[44px] font-normal leading-[1.04] tracking-[-0.02em] text-ink md:text-[56px]">
                ProofPass journey
              </h2>
            </div>
            <p className="max-w-[300px] text-[14.5px] leading-[22px] text-ink/80">
              From a signature at your issuer to a check in seconds. Four steps, and you decide at the third.
            </p>
          </div>

          <StepRail steps={JOURNEY_STEPS} className="mt-12 md:mt-14" />
        </div>
      </section>

      {/* Minimal footer matching ./pngs/B-landing/ */}
      <footer className="border-t border-line/12 bg-bg">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-2.5 px-5 py-7 md:flex-row md:items-center md:justify-between md:px-10 lg:px-12">
          <div className="inline-flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.12em] text-ink">
            <BrandMark size={16} />
            <span>ProofPass</span>
          </div>
          <p className="font-mono text-[10.5px] font-medium uppercase tracking-[0.09em] text-muted">
            Demo build · Base Sepolia testnet
          </p>
          <p className="font-mono text-[10.5px] font-medium uppercase tracking-[0.09em] text-muted num">
            © 2026 ProofPass
          </p>
        </div>
      </footer>
    </div>
  );
}
