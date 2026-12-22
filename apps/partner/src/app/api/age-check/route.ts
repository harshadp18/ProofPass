import { z } from "zod";
import { createRequest } from "@/lib/proofpass";

const Body = z.object({ mode: z.enum(["redirect", "qr"]) }).strict();

export async function POST(request: Request) {
  const { origin } = new URL(request.url);
  if (request.headers.get("origin") !== origin)
    return Response.json({ error: "This origin is not allowed." }, { status: 403 });
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ error: "Invalid request." }, { status: 400 });
  try {
    if (body.data.mode === "qr") {
      const { requestId, walletUrl, expiresAt } = await createRequest();
      return Response.json({ requestId, walletUrl, expiresAt }, { status: 201 });
    }
    // The platform accepts this address only if its host is our verified domain.
    const { requestId, walletUrl, state } = await createRequest(`${origin}/verify/callback`);
    const cookie = `pp_check=${requestId}.${state}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`;
    return Response.json({ walletUrl }, { status: 201, headers: { "set-cookie": cookie } });
  } catch {
    return Response.json(
      { error: "Could not start the age check. Please try again." },
      { status: 502 },
    );
  }
}
