import { isPdf } from "@proofpass/attest";
import { AttestMarksheetFields } from "@proofpass/core/api/bridge";
import { env } from "@/env";
import { attestMarksheetPdf } from "@/server/attest";
import { ApiError, MAX_JSON_BYTES, parse, preflight, readBody, route } from "@/server/http";
import { assertBridge } from "@/server/kinds";
import { rateLimit, rateLimitIp } from "@/server/rate-limit";

/** The file and the text parts. Everything stays in memory (SPEC §9.27). */
async function readUpload(req: Request) {
  const type = req.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("multipart/form-data;"))
    throw new ApiError("UNSUPPORTED_MEDIA_TYPE");
  const max = env().MAX_PDF_BYTES;
  const body = await readBody(req, max + MAX_JSON_BYTES);
  try {
    const form = await new Response(new Uint8Array(body), {
      headers: { "content-type": type },
    })
      .formData()
      .catch(() => {
        throw new ApiError("VALIDATION_FAILED");
      });
    const parts = [...form.entries()];
    const file = form.get("file");
    if (!(file instanceof File) || new Set(parts.map(([k]) => k)).size !== parts.length)
      throw new ApiError("VALIDATION_FAILED");
    if (file.size > max) throw new ApiError("PAYLOAD_TOO_LARGE");
    // A missing proof is a bad proof, not a malformed request (SPEC TI-26).
    const fields = parse(AttestMarksheetFields, {
      proof: "",
      ...Object.fromEntries(parts.filter(([k]) => k !== "file")),
    });
    const pdf = new Uint8Array(await file.arrayBuffer());
    // By its content: a forwarded file often has no name, or no type but "octet-stream" (DV-78).
    if (file.type.startsWith("image/") || !isPdf(pdf))
      throw new ApiError("UNSUPPORTED_MEDIA_TYPE");
    return { pdf, proof: fields.proof };
  } finally {
    body.fill(0);
  }
}

export const POST = route({ origin: "wallet" }, async ({ req }) => {
  assertBridge();
  await rateLimitIp("attest-doc", req);
  await rateLimit("attest-global", "all");
  const { pdf, proof } = await readUpload(req);
  return Response.json(await attestMarksheetPdf(pdf, proof));
});
export const OPTIONS = preflight;
