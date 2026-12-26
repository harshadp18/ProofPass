/** `pnpm dev`: every app, and the Document Bridge (3005) when `.env.bridge` exists. */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";

const commands = ["pnpm -r --parallel dev"];
if (existsSync(new URL("../.env.bridge", import.meta.url)))
  commands.push("pnpm --filter @proofpass/issuer dev:bridge");
else console.log("No .env.bridge: the Document Bridge (3005) is not started.");

// Ctrl+C reaches the children by itself, because they share this terminal.
for (const command of commands)
  spawn(command, { shell: true, stdio: "inherit" }).on("exit", (code) => (process.exitCode ||= code ?? 1));
