import { NextResponse } from "next/server";
import { createReducedCheckResponse, getServerPartnerApiKey } from "@/lib/partner-server";

export async function POST(request: Request) {
  const url = new URL(request.url);
  const mock = url.searchParams.get("mock");

  // Validate key presence server-side without ever returning it to the client
  const apiKey = getServerPartnerApiKey();
  void apiKey;

  if (mock?.toUpperCase() === "CREATE_FAILED") {
    return NextResponse.json(
      { error: "Could not start verification request. Try again." },
      { status: 502 },
    );
  }

  const reduced = createReducedCheckResponse(mock);
  return NextResponse.json(reduced, { status: 201 });
}
