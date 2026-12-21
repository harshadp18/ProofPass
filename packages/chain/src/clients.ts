import {
  createPublicClient,
  createWalletClient,
  fallback,
  http,
  type Chain,
  type Hex,
  type PublicClient,
  type Transport,
  type WalletClient,
  type Account,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { baseSepolia, hardhat } from 'viem/chains';

export const SUPPORTED_CHAIN_IDS = [84532, 31337] as const;
export type SupportedChainId = (typeof SUPPORTED_CHAIN_IDS)[number];

export interface ChainEnv {
  chainId: SupportedChainId;
  rpcUrlPrimary?: string;
  rpcUrlSecondary?: string;
  registryAddress: Hex;
}

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const PRIVATE_KEY = /^0x[0-9a-fA-F]{64}$/;

/** Validates the chain part of an app env (§14, §6.5). Any other CHAIN_ID is rejected. */
export function parseChainEnv(raw: Record<string, string | undefined>): ChainEnv {
  const chainId = Number(raw.CHAIN_ID);
  if (!(SUPPORTED_CHAIN_IDS as readonly number[]).includes(chainId)) {
    throw new Error('CHAIN_ID must be 84532 (Base Sepolia) or 31337 (local tests)');
  }
  const registryAddress = raw.REGISTRY_ADDRESS ?? '';
  if (!ADDRESS.test(registryAddress)) throw new Error('REGISTRY_ADDRESS must be 0x + 40 hex');
  if (chainId === 84532 && !raw.RPC_URL_PRIMARY && !raw.RPC_URL_SECONDARY) {
    throw new Error('RPC_URL_PRIMARY or RPC_URL_SECONDARY is required for Base Sepolia');
  }
  return {
    chainId: chainId as SupportedChainId,
    rpcUrlPrimary: raw.RPC_URL_PRIMARY || undefined,
    rpcUrlSecondary: raw.RPC_URL_SECONDARY || undefined,
    registryAddress: registryAddress as Hex,
  };
}

export const chainFor = (id: SupportedChainId): Chain => (id === 84532 ? baseSepolia : hardhat);

/** Base Sepolia: fallback(primary, secondary), 4 s timeout each. 31337: single local transport. */
export function transportFor(env: ChainEnv): Transport {
  if (env.chainId === 31337)
    return http(env.rpcUrlPrimary ?? 'http://127.0.0.1:8545', { timeout: 4000 });
  const urls = [env.rpcUrlPrimary, env.rpcUrlSecondary].filter((u): u is string => !!u);
  return fallback(urls.map((u) => http(u, { timeout: 4000 })));
}

export function createChainPublicClient(env: ChainEnv): PublicClient {
  return createPublicClient({
    chain: chainFor(env.chainId),
    transport: transportFor(env),
  }) as PublicClient;
}

/** Testnet-only keys: PLATFORM_ADMIN_PRIVATE_KEY (platform) or ISSUER_CONTROLLER_PRIVATE_KEY (issuer). */
export function createChainWalletClient(
  env: ChainEnv,
  privateKey: string,
): WalletClient<Transport, Chain, Account> {
  if (!PRIVATE_KEY.test(privateKey)) throw new Error('private key must be 0x + 64 hex');
  return createWalletClient({
    account: privateKeyToAccount(privateKey as Hex),
    chain: chainFor(env.chainId),
    transport: transportFor(env),
  });
}
