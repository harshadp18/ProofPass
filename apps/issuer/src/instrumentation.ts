/** Validates the environment when the server starts (SPEC §14). */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { env } = await import("./env");
    if (env().ISSUER_KIND === "BRIDGE") {
      // A certificate that differs from its fingerprint stops the server.
      const { aadhaarAnchors, pdfRoots } = await import("./server/anchors");
      aadhaarAnchors();
      pdfRoots();
    }
  }
}
