/** Phase 2 exit check: reads getIssuer(0x0…0) and prints `exists: false` (§13 Phase 2). */
import { zeroHash } from 'viem';
import { createChainPublicClient, createRegistryReader, parseChainEnv } from '../src/index';

const env = parseChainEnv(process.env);
const reader = createRegistryReader({
  client: createChainPublicClient(env),
  address: env.registryAddress,
  cacheSeconds: 0,
});
const issuer = await reader.getIssuer(zeroHash);
console.log(`chainId: ${env.chainId}, registry: ${env.registryAddress}, exists: ${issuer.exists}`);
