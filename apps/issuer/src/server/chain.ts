import {
  createChainPublicClient,
  createChainWalletClient,
  createRegistryWriter,
  type RegistryWriter,
} from "@proofpass/chain";
import { env } from "@/env";

let writer: RegistryWriter | undefined;

/** Registry writes with the controller key (testnet only). */
export function registryWriter(): RegistryWriter {
  const { chain, ISSUER_CONTROLLER_PRIVATE_KEY } = env();
  return (writer ??= createRegistryWriter({
    publicClient: createChainPublicClient(chain),
    walletClient: createChainWalletClient(chain, ISSUER_CONTROLLER_PRIVATE_KEY),
    address: chain.registryAddress,
  }));
}
