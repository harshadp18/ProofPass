import { headers } from "next/headers";
import { signedInEmail } from "@/server/auth";
import { LoginForm } from "./LoginForm";

export default async function IssuerLoginPage() {
  return <LoginForm signedInAs={await signedInEmail(await headers())} />;
}
