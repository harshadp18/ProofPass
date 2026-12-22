/** Environment of the partner site (SPEC §9.25). Server only; never log a value from here. */
import { z } from "zod";

const Schema = z.object({
  PLATFORM_ORIGIN: z.url(),
  PARTNER_API_KEY: z.string().regex(/^pp_sk_[A-Za-z0-9_-]{43}$/),
  PARTNER_POLICY_ID: z.string().min(1).default("age-over-18"),
  PARTNER_RESULT_SECRET: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "must be base64 of 32 bytes"),
});

let cached: z.infer<typeof Schema> | undefined;

/** Read on first use, so `next build` needs no secrets. */
export function env() {
  if (cached) return cached;
  const parsed = Schema.safeParse(process.env);
  if (!parsed.success) {
    // Names and rules only: an invalid value may be a secret.
    const list = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment: ${list}`);
  }
  return (cached = parsed.data);
}
