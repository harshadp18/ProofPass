import { cn } from "@/lib/cn";

export interface StepItem {
  index: string;
  title: string;
  description: string;
  meta: string;
  active?: boolean;
}

export interface StepRailProps {
  steps: StepItem[];
  className?: string;
}

/**
 * 8-second synchronized phase offsets (negative delays ensure every node and
 * connector beam starts cleanly in-phase on frame 0 with zero first-cycle gap).
 */
const NODE_DELAYS = ["0s", "-6.08s", "-4.16s", "-2.24s"] as const;
const BEAM_DELAYS = ["-7.44s", "-5.52s", "-3.6s"] as const;

/**
 * Ringed-dot dashed step rail matching ./pngs/A-design-system (15 - RAIL)
 * and ./pngs/B-landing (ProofPass journey).
 * Connector strictly stops at the final step circle (04 Verify) and animates
 * sequentially with pure CSS (frozen with step 03 accented under reduced motion).
 */
export function StepRail({ steps, className }: StepRailProps) {
  return (
    <ol className={cn("grid grid-cols-1 gap-8 md:grid-cols-4 md:gap-6", className)}>
      {steps.map((step, i) => {
        const isLast = i === steps.length - 1;
        const nodeDelay = NODE_DELAYS[i] ?? "0s";
        const beamDelay = BEAM_DELAYS[i] ?? "0s";

        return (
          <li key={step.index} className="relative flex gap-5 md:flex-col md:gap-0">
            {/* Connector track strictly between node i and node i+1 (nothing past 04 Verify) */}
            {!isLast && (
              <>
                {/* Mobile vertical connector */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-[25px] top-[52px] bottom-[-32px] w-[2px] overflow-hidden md:hidden"
                >
                  <span className="block h-full w-full pp-track-y" />
                  <span
                    className="pp-beam-y absolute inset-x-0 top-0 h-[55%] rounded-full"
                    style={{ animationDelay: beamDelay }}
                  />
                </span>

                {/* Desktop horizontal connector */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none hidden md:block md:absolute md:left-[52px] md:right-[-24px] md:top-[25px] md:h-[2px] md:overflow-hidden"
                >
                  <span className="block h-full w-full pp-track-x" />
                  <span
                    className="pp-beam-x absolute inset-y-0 left-0 w-[42%] rounded-full"
                    style={{ animationDelay: beamDelay }}
                  />
                </span>
              </>
            )}

            {/* Ringed marker node with synchronized cobalt pulse + outer halo ping */}
            <span className="relative z-10 inline-flex h-[52px] w-[52px] shrink-0 items-center justify-center">
              <span
                aria-hidden="true"
                className="pp-node-halo pointer-events-none absolute inset-0 rounded-full border border-accent"
                style={{ animationDelay: nodeDelay }}
              />
              <span
                aria-hidden="true"
                data-default-accent={step.active ? "true" : undefined}
                className="pp-node-ring relative inline-flex h-[52px] w-[52px] items-center justify-center rounded-full border border-ink/32 bg-bg"
                style={{ animationDelay: nodeDelay }}
              >
                <span
                  data-default-accent={step.active ? "true" : undefined}
                  className="pp-node-dot h-2.5 w-2.5 rounded-full bg-ink"
                  style={{ animationDelay: nodeDelay }}
                />
              </span>
            </span>

            <div className="md:mt-6">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted num">
                {step.index}
              </p>
              <h3
                className="pp-node-title mt-1.5 font-serif text-[28px] font-normal leading-[32px] tracking-[-0.015em] text-ink"
                style={{ animationDelay: nodeDelay }}
              >
                {step.title}
              </h3>
              <p className="mt-2 max-w-[230px] text-[14px] leading-[21px] text-ink/85">
                {step.description}
              </p>
              <div className="mt-4 max-w-[230px] border-t border-ink/10 pt-3">
                <p className="font-mono text-[10.5px] font-medium uppercase tracking-[0.07em] text-muted">
                  {step.meta}
                </p>
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
