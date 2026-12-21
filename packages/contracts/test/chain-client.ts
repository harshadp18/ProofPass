/** packages/chain reader + writer against the simulated chain (SPEC §6.5). */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { network } from 'hardhat';
import { keccak256, toHex } from 'viem';
import { ChainError, createRegistryReader, createRegistryWriter } from '@proofpass/chain';
import { issuerIdHash } from '@proofpass/core/chain/ids';

describe('@proofpass/chain against IssuerRegistry', async () => {
  const { viem } = await network.connect();
  const [admin, controller] = await viem.getWalletClients();
  const publicClient = await viem.getPublicClient();

  it('writes return tx hash + block; reads decode; reverts map to CHAIN_TX_REVERTED', async () => {
    const registry = await viem.deployContract('IssuerRegistry', [0, admin!.account.address]);
    const adminW = createRegistryWriter({
      walletClient: admin!,
      publicClient,
      address: registry.address,
    });
    const ctrlW = createRegistryWriter({
      walletClient: controller!,
      publicClient,
      address: registry.address,
    });
    const reader = createRegistryReader({
      client: publicClient,
      address: registry.address,
      cacheSeconds: 30,
    });

    const id = issuerIdHash('https://college.example');
    const k1 = keccak256(toHex('k1'));
    const list = keccak256(toHex('https://college.example/status/1'));
    const res = await adminW.registerIssuer(
      id,
      controller!.account.address,
      'https://college.example/.well-known/jwt-vc-issuer',
      k1,
    );
    assert.match(res.txHash, /^0x[0-9a-f]{64}$/);
    assert.ok(res.blockNumber > 0n);

    const issuer = await reader.getIssuer(id);
    assert.equal(issuer.exists, true);
    assert.equal(issuer.active, true);
    assert.equal((await reader.getKey(id, k1)).state, 'ACTIVE');

    await ctrlW.retireKey(id, k1);
    assert.equal((await reader.getKey(id, k1)).state, 'ACTIVE', 'getKey is cached for 30 s');
    reader.clearCache();
    assert.equal((await reader.getKey(id, k1)).state, 'RETIRED');

    await ctrlW.setStatusAnchor(id, list, keccak256(toHex('d1')), 1n);
    assert.equal((await reader.getStatusAnchor(id, list)).version, 1n);
    await ctrlW.setStatusAnchor(id, list, keccak256(toHex('d2')), 2n);
    assert.equal((await reader.getStatusAnchor(id, list)).version, 2n, 'anchor is never cached');

    await assert.rejects(
      adminW.setStatusAnchor(id, list, keccak256(toHex('d3')), 3n),
      (e: unknown) => {
        assert.ok(e instanceof ChainError);
        assert.equal(e.code, 'CHAIN_TX_REVERTED');
        assert.equal(e.revertReason, 'NotIssuerController');
        return true;
      },
    );
    const zero = await reader.getIssuer(`0x${'00'.repeat(32)}`);
    assert.equal(zero.exists, false);
  });
});
