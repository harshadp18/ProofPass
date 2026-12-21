import { NextResponse } from "next/server";
import { getServerPartnerApiKey, resolveMockPartnerStatus } from "@/lib/partner-server";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const url = new URL(request.url);
  const mock = url.searchParams.get("mock");
  const complete = url.searchParams.get("complete") === "1";

  // Key stays strictly server-side
  const apiKey = getServerPartnerApiKey();
  void apiKey;

  if (!complete && !mock) {
    return NextResponse.json({ requestId: id, state: "PENDING" });
  }

  const status = resolveMockPartnerStatus(id, mock);
  return NextResponse.json(status);
}
