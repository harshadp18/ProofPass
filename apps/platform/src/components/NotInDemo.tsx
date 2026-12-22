import { Backdrop } from "./Backdrop";
import { Card, LinkButton } from "./ui";

/** Replaces a tier 2 screen that has no API yet (SPEC §10.3). */
export function NotInDemo() {
  return (
    <div className="relative min-h-dvh flex items-center justify-center p-6 text-ink">
      <Backdrop variant="ambient" position="fixed" />
      <Card surface="glass" padded="xl" className="relative z-10 max-w-md text-center">
        <p className="text-[15px] text-ink">This feature is not part of the demo yet.</p>
        <LinkButton href="/" variant="secondary" className="mt-5">
          Back to home
        </LinkButton>
      </Card>
    </div>
  );
}
