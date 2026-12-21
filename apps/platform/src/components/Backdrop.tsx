import { cn } from "@/lib/cn";

export interface BackdropProps {
  variant?: "hero" | "ambient";
  position?: "fixed" | "absolute";
  className?: string;
}

/**
 * Full-bleed decorative hillside vault-door backdrop with subtle vertical reeded sheen.
 * - hero: keeps sky, clouds, hills and vault door vibrant and crisp, with only a light
 *   localized readability gradient behind the left/top hero typography.
 * - ambient: gentle frosted off-white wash behind wallet/auth surfaces.
 */
export function Backdrop({
  variant = "ambient",
  position = "fixed",
  className,
}: BackdropProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        position === "fixed" ? "fixed inset-0 -z-10" : "absolute inset-0 z-0",
        "pointer-events-none select-none overflow-hidden bg-bg",
        className,
      )}
    >
      <picture className="block h-full w-full">
        <source media="(min-width: 768px)" srcSet="/images/bg-vault-desktop.webp" />
        <img
          src="/images/bg-vault-mobile.webp"
          alt=""
          className={cn(
            "h-full w-full object-cover",
            variant === "hero"
              ? "object-[50%_72%] md:object-[68%_58%]"
              : "object-[70%_65%]",
          )}
        />
      </picture>

      {variant === "hero" ? (
        <>
          {/* Ultra-light localized readability gradient behind hero text only — right side vault door stays vivid */}
          <div className="hidden md:block absolute inset-y-0 left-0 w-[56%] bg-gradient-to-r from-[#eef4f7]/50 via-[#eef4f7]/16 to-transparent" />
          <div className="md:hidden absolute inset-x-0 top-0 h-[56%] bg-gradient-to-b from-[#eef4f7]/50 via-[#eef4f7]/18 to-transparent" />
          <div className="absolute inset-0 reeded" />
        </>
      ) : (
        <div className="absolute inset-0 bg-bg/38 reeded" />
      )}
    </div>
  );
}
