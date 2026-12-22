import {
  createChainPublicClient,
  createChainWalletClient,
  createRegistryReader,
  createRegistryWriter,
  type RegistryReader,
  type RegistryWriter,
} from "@proofpass/chain";
import { env } from "@/env";

let reader: RegistryReader | undefined;
let writer: RegistryWriter | undefined;

export function registryReader(): RegistryReader {
  const { chain, CHAIN_CACHE_SECONDS } = env();
  return (reader ??= createRegistryReader({
    client: createChainPublicClient(chain),
    address: chain.registryAddress,
    cacheSeconds: CHAIN_CACHE_SECONDS,
  }));
}

/** Registry writes with the platform admin key (testnet only). */
export function registryWriter(): RegistryWriter {
  const { chain, PLATFORM_ADMIN_PRIVATE_KEY } = env();
  return (writer ??= createRegistryWriter({
    publicClient: createChainPublicClient(chain),
    walletClient: createChainWalletClient(chain, PLATFORM_ADMIN_PRIVATE_KEY),
    address: chain.registryAddress,
  }));
}
