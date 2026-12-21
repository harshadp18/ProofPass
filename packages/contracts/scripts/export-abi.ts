/** Writes packages/core/src/chain/abi.ts from the compiled artifact (SPEC §6.4 step 3). */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const artifact = resolve(here, '../artifacts/contracts/IssuerRegistry.sol/IssuerRegistry.json');
const out = resolve(here, '../../core/src/chain/abi.ts');
const { abi } = JSON.parse(readFileSync(artifact, 'utf8')) as { abi: unknown[] };
writeFileSync(
  out,
  `// (gen) by packages/contracts/scripts/export-abi.ts — do not edit.\nexport const ISSUER_REGISTRY_ABI = ${JSON.stringify(abi, null, 2)} as const;\n`,
);
console.log(`wrote ${abi.length} ABI entries to ${out}`);
