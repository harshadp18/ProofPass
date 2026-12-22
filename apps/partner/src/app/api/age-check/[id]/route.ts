import { fetchResult } from "@/lib/proofpass";

/** Polled by the phone path. It returns four fields and nothing else about the holder. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const headers = { "cache-control": "no-store" };
  try {
    const result = await fetchResult((await params).id, new URL(request.url).hostname);
    return Response.json(result, { headers });
  } catch {
    return Response.json({ error: "The result is not available." }, { status: 502, headers });
  }
}
