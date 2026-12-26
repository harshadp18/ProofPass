import { clearVaultCookie, logoutVault, vaultRoute } from "@/server/holder-vaults";
import { noContent } from "@/server/http";

export const POST = vaultRoute(async ({ req }) => {
  await logoutVault(req);
  return noContent({ "Set-Cookie": clearVaultCookie() });
});
