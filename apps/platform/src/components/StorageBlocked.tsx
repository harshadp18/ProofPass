import { Backdrop } from "./Backdrop";
import { Card } from "./ui";

/** Shown in place of a wallet screen when the browser offers no IndexedDB (`IDB_UNAVAILABLE`). */
export function StorageBlocked() {
  return (
    <div className="relative min-h-dvh flex items-center justify-center p-6 text-ink">
      <Backdrop variant="ambient" position="fixed" />
      <Card surface="glass" padded="lg" className="relative z-10 max-w-md text-center">
        <p className="text-[15px] text-ink">
          This browser blocks wallet storage. Use a normal browser window.
        </p>
      </Card>
    </div>
  );
}
