/** The result in `/?result=` (SPEC §9.25 step 3): signed for 60 s, so nobody can type an outcome. */
import { createHmac } from "node:crypto";
import { z } from "zod";
import { env } from "@/env";
import type { Booking } from "./booking";
import { sameSecret } from "./proofpass";

const LIFETIME_MS = 60_000;
const Payload = z.object({
  exp: z.number(),
  booking: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("UNLOCKED") }),
    z.object({ kind: z.literal("UNDER_18") }),
    z.object({ kind: z.literal("ERROR"), message: z.string() }),
  ]),
});

const mac = (body: string): string =>
  createHmac("sha256", Buffer.from(env().PARTNER_RESULT_SECRET, "base64"))
    .update(body)
    .digest("base64url");

export function signResult(booking: Booking): string {
  const body = Buffer.from(JSON.stringify({ exp: Date.now() + LIFETIME_MS, booking })).toString(
    "base64url",
  );
  return `${body}.${mac(body)}`;
}

/** Null for a value that is changed, expired or not ours. */
export function readResult(value: string): Booking | null {
  const [body = "", signature = ""] = value.split(".");
  if (!sameSecret(signature, mac(body))) return null;
  const { exp, booking } = Payload.parse(JSON.parse(Buffer.from(body, "base64url").toString()));
  return exp > Date.now() ? booking : null;
}
