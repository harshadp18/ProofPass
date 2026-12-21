import { ISSUER_REGISTRY_ABI } from '@proofpass/core/chain/abi';
import {
  decodeErrorResult,
  type Account,
  type Chain,
  type Hex,
  type PublicClient,
  type Transport,
  type WalletClient,
} from 'viem';

export type ChainErrorCode = 'CHAIN_TX_REVERTED' | 'CHAIN_UNAVAILABLE';

export class ChainError extends Error {
  constructor(
    readonly code: ChainErrorCode,
    message: string,
    readonly revertReason?: string,
  ) {
    super(message);
    this.name = 'ChainError';
  }
}

export interface WriteResult {
  txHash: Hex;
  blockNumber: bigint;
}

type WriteFn =
  | 'registerIssuer'
  | 'setIssuerActive'
  | 'setIssuerController'
  | 'addKey'
  | 'retireKey'
  | 'markKeyCompromised'
  | 'setStatusAnchor';

/** Subsets of viem clients, so Hardhat's clients and app clients both fit. */
export type WriteWalletClient = Pick<
  WalletClient<Transport, Chain | undefined, Account | undefined>,
  'writeContract' | 'account' | 'chain'
>;
export type WaitClient = Pick<PublicClient, 'waitForTransactionReceipt'>;

/**
 * Walks the error `cause` chain (duck-typed, so errors from another viem copy work too) and
 * decodes custom-error revert data with the registry ABI.
 */
function findRevert(e: unknown): { reverted: boolean; reason?: string } {
  let cur: unknown = e;
  let reverted = false;
  for (let depth = 0; cur && typeof cur === 'object' && depth < 12; depth++) {
    const o = cur as {
      name?: string;
      data?: unknown;
      raw?: unknown;
      message?: string;
      cause?: unknown;
    };
    if (o.name === 'ContractFunctionRevertedError') {
      reverted = true;
      const d = o.data as { errorName?: string } | undefined;
      if (d?.errorName) return { reverted, reason: d.errorName };
    }
    for (const candidate of [o.raw, o.data]) {
      if (typeof candidate === 'string' && /^0x[0-9a-fA-F]{8,}$/.test(candidate)) {
        try {
          const decoded = decodeErrorResult({ abi: ISSUER_REGISTRY_ABI, data: candidate as Hex });
          return { reverted: true, reason: decoded.errorName };
        } catch {
          reverted = true;
        }
      }
    }
    if (typeof o.message === 'string' && /revert/i.test(o.message)) reverted = true;
    cur = o.cause;
  }
  return { reverted };
}

function toChainError(e: unknown): ChainError {
  if (e instanceof ChainError) return e;
  const r = findRevert(e);
  if (r.reverted) return new ChainError('CHAIN_TX_REVERTED', 'transaction reverted', r.reason);
  return new ChainError('CHAIN_UNAVAILABLE', 'chain RPC unavailable');
}

/** Registry writes: writeContract, then wait for 1 confirmation (60 s); reverted receipt → CHAIN_TX_REVERTED (§6.5). */
export function createRegistryWriter(opts: {
  walletClient: WriteWalletClient;
  publicClient: WaitClient;
  address: Hex;
}) {
  const account = opts.walletClient.account;
  if (!account) throw new Error('wallet client needs an account');

  async function write(functionName: WriteFn, args: readonly unknown[]): Promise<WriteResult> {
    let hash: Hex;
    try {
      hash = await opts.walletClient.writeContract({
        address: opts.address,
        abi: ISSUER_REGISTRY_ABI,
        functionName,
        args,
        account: account!,
        chain: opts.walletClient.chain ?? null,
      } as Parameters<WriteWalletClient['writeContract']>[0]);
    } catch (e) {
      throw toChainError(e);
    }
    let receipt;
    try {
      receipt = await opts.publicClient.waitForTransactionReceipt({
        hash,
        confirmations: 1,
        timeout: 60_000,
      });
    } catch (e) {
      throw toChainError(e);
    }
    if (receipt.status === 'reverted')
      throw new ChainError('CHAIN_TX_REVERTED', `transaction ${hash} reverted`);
    return { txHash: hash, blockNumber: receipt.blockNumber };
  }

  return {
    registerIssuer: (id: Hex, controller: Hex, metadataUri: string, initialKey: Hex) =>
      write('registerIssuer', [id, controller, metadataUri, initialKey]),
    setIssuerActive: (id: Hex, active: boolean) => write('setIssuerActive', [id, active]),
    setIssuerController: (id: Hex, controller: Hex) =>
      write('setIssuerController', [id, controller]),
    addKey: (id: Hex, thumbprint: Hex) => write('addKey', [id, thumbprint]),
    retireKey: (id: Hex, thumbprint: Hex) => write('retireKey', [id, thumbprint]),
    markKeyCompromised: (id: Hex, thumbprint: Hex) => write('markKeyCompromised', [id, thumbprint]),
    setStatusAnchor: (id: Hex, listIdHash: Hex, digest: Hex, version: bigint) =>
      write('setStatusAnchor', [id, listIdHash, digest, version]),
  };
}

export type RegistryWriter = ReturnType<typeof createRegistryWriter>;
