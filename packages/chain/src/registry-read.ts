import { ISSUER_REGISTRY_ABI } from '@proofpass/core/chain/abi';
import type { Hex, PublicClient } from 'viem';

export const KEY_STATES = ['NONE', 'ACTIVE', 'RETIRED', 'COMPROMISED'] as const;
export type KeyStateName = (typeof KEY_STATES)[number];

export interface OnchainIssuer {
  controller: Hex;
  metadataUri: string;
  active: boolean;
  exists: boolean;
  registeredAt: bigint;
}
export interface OnchainKey {
  state: KeyStateName;
  addedAt: bigint;
  retiredAt: bigint;
}
export interface OnchainStatusAnchor {
  digest: Hex;
  version: bigint;
  updatedAt: bigint;
}

/** The subset of a viem PublicClient the reader needs. */
export type ReadClient = Pick<PublicClient, 'readContract'>;

export interface RegistryReader {
  getIssuer(issuerIdHash: Hex): Promise<OnchainIssuer>;
  getKey(issuerIdHash: Hex, thumbprint: Hex): Promise<OnchainKey>;
  /** Never cached (§5.7.4 step 6). */
  getStatusAnchor(issuerIdHash: Hex, listIdHash: Hex): Promise<OnchainStatusAnchor>;
  clearCache(): void;
}

/**
 * Registry reads with `blockTag: "latest"`. `getIssuer` and `getKey` are cached in memory for
 * `cacheSeconds` (CHAIN_CACHE_SECONDS, default 30), keyed by function + args (§6.5).
 * Errors are never cached.
 */
export function createRegistryReader(opts: {
  client: ReadClient;
  address: Hex;
  cacheSeconds?: number;
  now?: () => number;
}): RegistryReader {
  const ttlMs = (opts.cacheSeconds ?? 30) * 1000;
  const now = opts.now ?? Date.now;
  const cache = new Map<string, { at: number; value: unknown }>();

  async function read(
    functionName: 'getIssuer' | 'getKey' | 'getStatusAnchor',
    args: Hex[],
    cached: boolean,
  ) {
    const key = `${functionName}:${args.join(':').toLowerCase()}`;
    if (cached && ttlMs > 0) {
      const hit = cache.get(key);
      if (hit && now() - hit.at < ttlMs) return hit.value;
    }
    const value: unknown = await opts.client.readContract({
      address: opts.address,
      abi: ISSUER_REGISTRY_ABI,
      functionName,
      args,
      blockTag: 'latest',
    } as Parameters<ReadClient['readContract']>[0]);
    if (cached && ttlMs > 0) cache.set(key, { at: now(), value });
    return value;
  }

  return {
    async getIssuer(id) {
      const r = (await read('getIssuer', [id], true)) as OnchainIssuer;
      return {
        controller: r.controller,
        metadataUri: r.metadataUri,
        active: r.active,
        exists: r.exists,
        registeredAt: BigInt(r.registeredAt),
      };
    },
    async getKey(id, thumbprint) {
      const r = (await read('getKey', [id, thumbprint], true)) as {
        state: number;
        addedAt: bigint;
        retiredAt: bigint;
      };
      const state = KEY_STATES[r.state];
      if (!state) throw new Error(`unknown key state ${r.state}`);
      return { state, addedAt: BigInt(r.addedAt), retiredAt: BigInt(r.retiredAt) };
    },
    async getStatusAnchor(id, listId) {
      const r = (await read('getStatusAnchor', [id, listId], false)) as OnchainStatusAnchor;
      return { digest: r.digest, version: BigInt(r.version), updatedAt: BigInt(r.updatedAt) };
    },
    clearCache: () => cache.clear(),
  };
}
