import { Backdrop } from "@/components/Backdrop";
import { Card, LinkButton } from "@/components/ui";
import { AlertTriangleIcon } from "@/components/ui/icons";

export default function OfflinePage() {
  return (
    <main className="relative min-h-dvh flex items-center justify-center p-6">
      <Backdrop variant="ambient" position="fixed" />
      <Card surface="solid" padded="xl" className="max-w-md text-center">
        <div className="mx-auto mb-3 inline-flex h-11 w-11 items-center justify-center rounded-full border border-warn/25 bg-warn/10 text-warn">
          <AlertTriangleIcon size={20} />
        </div>
        <h1 className="font-display text-[26px] font-bold leading-[32px] text-ink">
          You&apos;re offline
        </h1>
        <p className="mt-2 text-[14.5px] leading-[21px] text-muted">
          You can still view stored credentials already on this device, but new offers and live Base Sepolia verification require a connection.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <LinkButton href="/wallet" variant="primary">
            Open Wallet
          </LinkButton>
          <LinkButton href="/" variant="secondary">
            Back to home
          </LinkButton>
        </div>
      </Card>
    </main>
  );
}
