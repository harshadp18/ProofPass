/** What the page shows for a result. Shared by the server (return) and the browser (phone path). */
import { ERROR_MESSAGES } from "@proofpass/core/api/errors";
import { messageForCode } from "@proofpass/core/outcome";
import type { CheckResult } from "./proofpass";

export type Booking =
  | { kind: "UNLOCKED" }
  | { kind: "UNDER_18" }
  | { kind: "ERROR"; message: string };

export const NOT_YOUR_SESSION = "This response doesn't belong to your session.";
export const UNAVAILABLE = "Could not complete the age check. Please try again.";

/** Null while the holder has not answered. Only a claim that is exactly `true` unlocks. */
export function bookingFor(result: CheckResult): Booking | null {
  if (result.state === "PENDING" || result.state === "VERIFYING") return null;
  if (result.outcome === "VERIFIED" && result.ageOver18 === true) return { kind: "UNLOCKED" };
  if (result.outcome === "VERIFIED" && result.ageOver18 === false) return { kind: "UNDER_18" };
  const message = result.outcomeCode
    ? messageForCode(result.outcomeCode)
    : ERROR_MESSAGES.REQUEST_EXPIRED;
  return { kind: "ERROR", message };
}
