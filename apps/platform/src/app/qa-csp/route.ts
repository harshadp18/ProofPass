import { headers } from "next/headers";

export const dynamic = "force-dynamic";

/** TE-16: a page with scripts that the content security policy must block. Only in E2E runs. */
export async function GET(): Promise<Response> {
  if (process.env.NEXT_PUBLIC_E2E_HOOKS !== "true") return new Response(null, { status: 404 });
  const nonce = (await headers()).get("x-nonce") ?? "";
  const mark = (name: string) => `document.body.dataset.${name}="ran"`;
  return new Response(
    `<!doctype html><title>CSP</title><body>
<script>${mark("inline")}</script>
<script nonce="wrong">${mark("wrong")}</script>
<img src="data:," onerror='${mark("handler")}'>
<script nonce="${nonce}">${mark("allowed")}</script>`,
    { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );
}
