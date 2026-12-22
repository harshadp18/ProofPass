import { NextResponse, type NextRequest } from "next/server";
import { bookingFor, NOT_YOUR_SESSION, UNAVAILABLE, type Booking } from "@/lib/booking";
import { fetchResult, isOwnReturn } from "@/lib/proofpass";
import { signResult } from "@/lib/signed-result";

export async function GET(request: NextRequest) {
  const { origin, hostname, searchParams } = new URL(request.url);
  const own = isOwnReturn(request.cookies.get("pp_check")?.value ?? "", searchParams);
  let booking: Booking = { kind: "ERROR", message: NOT_YOUR_SESSION };
  if (own) {
    try {
      const result = await fetchResult(searchParams.get("pp_request")!, hostname);
      booking = bookingFor(result) ?? { kind: "ERROR", message: UNAVAILABLE };
    } catch {
      booking = { kind: "ERROR", message: UNAVAILABLE };
    }
  }
  const response = NextResponse.redirect(`${origin}/?result=${signResult(booking)}`, 303);
  // A foreign return must not end the visitor's own check.
  if (own) response.cookies.delete("pp_check");
  response.headers.set("cache-control", "no-store");
  return response;
}
