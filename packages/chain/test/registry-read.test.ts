import { describe, expect, it } from 'vitest';
import { createRegistryReader, parseChainEnv, type ReadClient } from '../src/index';

const ID = `0x${'11'.repeat(32)}` as const;
const KEY = `0x${'22'.repeat(32)}` as const;

function fakeClient() {
  const calls: string[] = [];
  const client = {
    async readContract({ functionName }: { functionName: string }) {
      calls.push(functionName);
      if (functionName === 'getIssuer')
        return {
          controller: `0x${'aa'.repeat(20)}`,
          metadataUri: 'u',
          active: true,
          exists: true,
          registeredAt: 1n,
        };
      if (functionName === 'getKey') return { state: 2, addedAt: 1n, retiredAt: 5n };
      return { digest: `0x${'33'.repeat(32)}`, version: 3n, updatedAt: 9n };
    },
  } as unknown as ReadClient;
  return { client, calls };
}

describe('registry reader (§6.5)', () => {
  it('caches getIssuer/getKey for cacheSeconds, never getStatusAnchor', async () => {
    let t = 0;
    const f = fakeClient();
    const r = createRegistryReader({
      client: f.client,
      address: `0x${'00'.repeat(20)}`,
      cacheSeconds: 30,
      now: () => t,
    });
    await r.getIssuer(ID);
    await r.getIssuer(ID);
    expect(await r.getKey(ID, KEY)).toEqual({ state: 'RETIRED', addedAt: 1n, retiredAt: 5n });
    await r.getKey(ID, KEY);
    await r.getStatusAnchor(ID, KEY);
    await r.getStatusAnchor(ID, KEY);
    expect(f.calls).toEqual(['getIssuer', 'getKey', 'getStatusAnchor', 'getStatusAnchor']);
    t = 30_000;
    await r.getIssuer(ID);
    expect(f.calls.filter((c) => c === 'getIssuer')).toHaveLength(2);
  });

  it('does not cache errors', async () => {
    let fail = true;
    const r = createRegistryReader({
      client: {
        async readContract() {
          if (fail) throw new Error('rpc down');
          return {
            controller: `0x${'aa'.repeat(20)}`,
            metadataUri: 'u',
            active: true,
            exists: true,
            registeredAt: 1n,
          };
        },
      } as unknown as ReadClient,
      address: `0x${'00'.repeat(20)}`,
    });
    await expect(r.getIssuer(ID)).rejects.toThrow();
    fail = false;
    expect((await r.getIssuer(ID)).exists).toBe(true);
  });
});

describe('parseChainEnv', () => {
  const addr = `0x${'ab'.repeat(20)}`;
  it('accepts 84532 and 31337, rejects others', () => {
    expect(
      parseChainEnv({
        CHAIN_ID: '84532',
        REGISTRY_ADDRESS: addr,
        RPC_URL_SECONDARY: 'https://sepolia.base.org',
      }).chainId,
    ).toBe(84532);
    expect(parseChainEnv({ CHAIN_ID: '31337', REGISTRY_ADDRESS: addr }).chainId).toBe(31337);
    expect(() => parseChainEnv({ CHAIN_ID: '1', REGISTRY_ADDRESS: addr })).toThrow();
    expect(() =>
      parseChainEnv({ CHAIN_ID: '84532', REGISTRY_ADDRESS: 'nope', RPC_URL_PRIMARY: 'x' }),
    ).toThrow();
    expect(() => parseChainEnv({ CHAIN_ID: '84532', REGISTRY_ADDRESS: addr })).toThrow();
  });
});
