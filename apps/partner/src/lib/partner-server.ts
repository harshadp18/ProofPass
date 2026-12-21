import { z } from "zod";

export const PartnerCheckResponseSchema = z.object({
  requestId: z.string(),
  walletUrl: z.string().url(),
  expiresAt: z.string(),
});
export type PartnerCheckResponse = z.infer<typeof PartnerCheckResponseSchema>;

export const PartnerStatusResponseSchema = z.object({
  requestId: z.string(),
  state: z.enum(["PENDING", "COMPLETED", "EXPIRED", "UNAVAILABLE"]),
  outcome: z.enum(["VERIFIED", "INCOMPLETE", "REJECTED", "EXPIRED", "WRONG_TYPE"]).optional(),
  ageOver18: z.boolean().optional(),
  message: z.string().optional(),
});
export type PartnerStatusResponse = z.infer<typeof PartnerStatusResponseSchema>;

/**
 * Reads PARTNER_API_KEY strictly on the server. Throws if ever imported in browser runtime.
 */
export function getServerPartnerApiKey(): string {
  if (typeof window !== "undefined") {
    throw new Error("PARTNER_API_KEY must never be read in the browser.");
  }
  return process.env.PARTNER_API_KEY ?? "";
}

export function getPlatformOrigin(): string {
  return process.env.NEXT_PUBLIC_PLATFORM_URL ?? "http://localhost:3000";
}

export function createReducedCheckResponse(mock?: string | null): PartnerCheckResponse {
  // Never include PARTNER_API_KEY in response payloads
  const requestId = `req-cinema-${Date.now().toString(36).slice(-5)}`;
  const platform = getPlatformOrigin();
  const mockQuery = mock ? `?mock=${encodeURIComponent(mock)}` : "";
  return {
    requestId,
    walletUrl: `${platform}/wallet/r/${encodeURIComponent(requestId)}${mockQuery}`,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
  };
}

export function resolveMockPartnerStatus(
  requestId: string,
  mock?: string | null,
): PartnerStatusResponse {
  const m = mock?.toUpperCase();
  if (m === "UNDER_18") {
    return {
      requestId,
      state: "COMPLETED",
      outcome: "VERIFIED",
      ageOver18: false,
      message: "You must be 18 or older to book this film.",
    };
  }
  if (m === "REJECTED") {
    return {
      requestId,
      state: "COMPLETED",
      outcome: "REJECTED",
      message: "Verification was rejected. Please try again.",
    };
  }
  if (m === "WRONG_TYPE") {
    return {
      requestId,
      state: "COMPLETED",
      outcome: "WRONG_TYPE",
      message: "That credential does not include an 18+ age claim.",
    };
  }
  if (m === "INCOMPLETE") {
    return {
      requestId,
      state: "COMPLETED",
      outcome: "INCOMPLETE",
      message: "Required age confirmation was missing.",
    };
  }
  if (m === "EXPIRED") {
    return {
      requestId,
      state: "EXPIRED",
      outcome: "EXPIRED",
      message: "This verification request expired before a response arrived.",
    };
  }
  if (m === "UNAVAILABLE") {
    return {
      requestId,
      state: "UNAVAILABLE",
      message: "Age verification service is temporarily unavailable.",
    };
  }

  return {
    requestId,
    state: "COMPLETED",
    outcome: "VERIFIED",
    ageOver18: true,
    message: "Age verified. Booking unlocked.",
  };
}
