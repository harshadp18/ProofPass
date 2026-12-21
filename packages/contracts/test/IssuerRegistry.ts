/** Contract tests C-01..C-16 (SPEC §6.3). node:test + viem via network.connect(). */
import assert from 'node:assert/strict';
import { before, beforeEach, describe, it } from 'node:test';
import { network } from 'hardhat';
import { getAddress, keccak256, toHex, zeroAddress, zeroHash, type Hex } from 'viem';

const ID = keccak256(toHex('https://college.example'));
const OTHER_ID = keccak256(toHex('https://unknown.example'));
const URI = 'https://college.example/.well-known/jwt-vc-issuer';
const K1 = keccak256(toHex('key-1'));
const K2 = keccak256(toHex('key-2'));
const LIST = keccak256(toHex('https://college.example/status/1'));
const DIGEST = keccak256(toHex('digest-1'));
const KeyState = { NONE: 0, ACTIVE: 1, RETIRED: 2, COMPROMISED: 3 } as const;

describe('IssuerRegistry', async () => {
  const { viem, networkHelpers } = await network.connect();
  const [admin, controller, stranger, newController, newAdmin] = await viem.getWalletClients();
  const publicClient = await viem.getPublicClient();
  const a = viem.assertions;
  let registry: Awaited<ReturnType<typeof deploy>>;

  async function deploy() {
    return viem.deployContract('IssuerRegistry', [0, admin!.account.address]);
  }
  const as = async (who: typeof admin) =>
    viem.getContractAt('IssuerRegistry', registry.address, { client: { wallet: who! } });
  const register = (id: Hex = ID, ctrl = controller!.account.address, uri = URI, key: Hex = K1) =>
    registry.write.registerIssuer([id, ctrl, uri, key]);
  const blockTime = async () => (await publicClient.getBlock()).timestamp;

  before(() => assert.ok(admin && controller && stranger && newController && newAdmin));
  beforeEach(async () => {
    registry = await deploy();
  });

  it('C-01 admin registers issuer; getIssuer and initial key; both events', async () => {
    await a.emitWithArgs(register(), registry, 'IssuerRegistered', [
      ID,
      getAddress(controller!.account.address),
      URI,
      K1,
    ]);
    const issuer = await registry.read.getIssuer([ID]);
    assert.equal(issuer.controller, getAddress(controller!.account.address));
    assert.equal(issuer.metadataUri, URI);
    assert.equal(issuer.active, true);
    assert.equal(issuer.exists, true);
    assert.equal(issuer.registeredAt, await blockTime());
    const key = await registry.read.getKey([ID, K1]);
    assert.equal(key.state, KeyState.ACTIVE);
    const r2 = await deploy();
    await a.emitWithArgs(
      r2.write.registerIssuer([ID, controller!.account.address, URI, K1]),
      r2,
      'KeyAdded',
      [ID, K1],
    );
  });

  it('C-02 non-admin registerIssuer reverts AccessControlUnauthorizedAccount', async () => {
    const r = await as(stranger);
    await a.revertWithCustomError(
      r.write.registerIssuer([ID, controller!.account.address, URI, K1]),
      registry,
      'AccessControlUnauthorizedAccount',
    );
  });

  it('C-03 duplicate registration reverts IssuerAlreadyExists', async () => {
    await register();
    await a.revertWithCustomError(register(), registry, 'IssuerAlreadyExists');
  });

  it('C-04 zero controller and empty URI', async () => {
    await a.revertWithCustomError(register(ID, zeroAddress), registry, 'InvalidAddress');
    await a.revertWithCustomError(
      register(ID, controller!.account.address, ''),
      registry,
      'EmptyMetadataUri',
    );
  });

  it('C-05 controller adds key; adding it again reverts KeyAlreadyExists', async () => {
    await register();
    const c = await as(controller);
    await c.write.addKey([ID, K2]);
    assert.equal((await registry.read.getKey([ID, K2])).state, KeyState.ACTIVE);
    await a.revertWithCustomError(c.write.addKey([ID, K2]), registry, 'KeyAlreadyExists');
  });

  it('C-06 stranger adds key → NotIssuerControllerOrAdmin', async () => {
    await register();
    const s = await as(stranger);
    await a.revertWithCustomError(s.write.addKey([ID, K2]), registry, 'NotIssuerControllerOrAdmin');
  });

  it('C-07 retire sets RETIRED and retiredAt; non-active key reverts KeyNotActive', async () => {
    await register();
    const c = await as(controller);
    await c.write.retireKey([ID, K1]);
    const key = await registry.read.getKey([ID, K1]);
    assert.equal(key.state, KeyState.RETIRED);
    assert.equal(key.retiredAt, await blockTime());
    await a.revertWithCustomError(c.write.retireKey([ID, K1]), registry, 'KeyNotActive');
    await a.revertWithCustomError(c.write.retireKey([ID, K2]), registry, 'KeyNotActive');
  });

  it('C-08 compromised from ACTIVE and RETIRED; unknown key reverts KeyNotFound', async () => {
    await register();
    const c = await as(controller);
    await c.write.addKey([ID, K2]);
    await c.write.markKeyCompromised([ID, K1]);
    assert.equal((await registry.read.getKey([ID, K1])).state, KeyState.COMPROMISED);
    await c.write.retireKey([ID, K2]);
    await c.write.markKeyCompromised([ID, K2]);
    assert.equal((await registry.read.getKey([ID, K2])).state, KeyState.COMPROMISED);
    await a.revertWithCustomError(
      c.write.markKeyCompromised([ID, keccak256(toHex('nope'))]),
      registry,
      'KeyNotFound',
    );
  });

  it('C-09 setStatusAnchor: controller ok, admin NotIssuerController, version must increase', async () => {
    await register();
    const c = await as(controller);
    await c.write.setStatusAnchor([ID, LIST, DIGEST, 1n]);
    const anchor = await registry.read.getStatusAnchor([ID, LIST]);
    assert.equal(anchor.digest, DIGEST);
    assert.equal(anchor.version, 1n);
    assert.equal(anchor.updatedAt, await blockTime());
    await a.revertWithCustomError(
      registry.write.setStatusAnchor([ID, LIST, DIGEST, 2n]),
      registry,
      'NotIssuerController',
    );
    await a.revertWithCustomError(
      c.write.setStatusAnchor([ID, LIST, DIGEST, 1n]),
      registry,
      'VersionNotIncreasing',
    );
    await c.write.setStatusAnchor([ID, LIST, DIGEST, 5n]);
    await a.revertWithCustomError(
      c.write.setStatusAnchor([ID, LIST, DIGEST, 4n]),
      registry,
      'VersionNotIncreasing',
    );
  });

  it('C-10 inactive issuer: addKey and setStatusAnchor revert IssuerInactive', async () => {
    await register();
    await registry.write.setIssuerActive([ID, false]);
    const c = await as(controller);
    await a.revertWithCustomError(c.write.addKey([ID, K2]), registry, 'IssuerInactive');
    await a.revertWithCustomError(
      c.write.setStatusAnchor([ID, LIST, DIGEST, 1n]),
      registry,
      'IssuerInactive',
    );
  });

  it('C-11 admin transfer is two-step with delay', async () => {
    const delayed = await viem.deployContract('IssuerRegistry', [3600, admin!.account.address]);
    await delayed.write.beginDefaultAdminTransfer([newAdmin!.account.address]);
    const asNew = await viem.getContractAt('IssuerRegistry', delayed.address, {
      client: { wallet: newAdmin! },
    });
    await a.revertWithCustomError(
      asNew.write.acceptDefaultAdminTransfer(),
      delayed,
      'AccessControlEnforcedDefaultAdminDelay',
    );
    await networkHelpers.time.increase(3601);
    await asNew.write.acceptDefaultAdminTransfer();
    assert.equal(await delayed.read.defaultAdmin(), getAddress(newAdmin!.account.address));
  });

  it('C-12 unknown issuer: every mutating call reverts IssuerNotFound', async () => {
    const c = await as(controller);
    await a.revertWithCustomError(
      registry.write.setIssuerActive([OTHER_ID, false]),
      registry,
      'IssuerNotFound',
    );
    await a.revertWithCustomError(
      registry.write.setIssuerController([OTHER_ID, controller!.account.address]),
      registry,
      'IssuerNotFound',
    );
    await a.revertWithCustomError(c.write.addKey([OTHER_ID, K1]), registry, 'IssuerNotFound');
    await a.revertWithCustomError(c.write.retireKey([OTHER_ID, K1]), registry, 'IssuerNotFound');
    await a.revertWithCustomError(
      c.write.markKeyCompromised([OTHER_ID, K1]),
      registry,
      'IssuerNotFound',
    );
    await a.revertWithCustomError(
      c.write.setStatusAnchor([OTHER_ID, LIST, DIGEST, 1n]),
      registry,
      'IssuerNotFound',
    );
  });

  it('C-13 zero values revert ZeroValue', async () => {
    await a.revertWithCustomError(register(zeroHash), registry, 'ZeroValue');
    await a.revertWithCustomError(
      register(ID, controller!.account.address, URI, zeroHash),
      registry,
      'ZeroValue',
    );
    await register();
    const c = await as(controller);
    await a.revertWithCustomError(c.write.addKey([ID, zeroHash]), registry, 'ZeroValue');
    await a.revertWithCustomError(
      c.write.setStatusAnchor([ID, zeroHash, DIGEST, 1n]),
      registry,
      'ZeroValue',
    );
    await a.revertWithCustomError(
      c.write.setStatusAnchor([ID, LIST, zeroHash, 1n]),
      registry,
      'ZeroValue',
    );
  });

  it('C-14 RETIRED/COMPROMISED keys cannot be re-added; double compromise reverts', async () => {
    await register();
    const c = await as(controller);
    await c.write.addKey([ID, K2]);
    await c.write.retireKey([ID, K1]);
    await a.revertWithCustomError(c.write.addKey([ID, K1]), registry, 'KeyAlreadyExists');
    await c.write.markKeyCompromised([ID, K2]);
    await a.revertWithCustomError(c.write.addKey([ID, K2]), registry, 'KeyAlreadyExists');
    await a.revertWithCustomError(
      c.write.markKeyCompromised([ID, K2]),
      registry,
      'KeyAlreadyCompromised',
    );
  });

  it('C-15 setIssuerController: event, new controller can add keys, old cannot', async () => {
    await register();
    await a.emitWithArgs(
      registry.write.setIssuerController([ID, newController!.account.address]),
      registry,
      'IssuerControllerChanged',
      [ID, getAddress(newController!.account.address)],
    );
    await (await as(newController)).write.addKey([ID, K2]);
    await a.revertWithCustomError(
      (await as(controller)).write.addKey([ID, keccak256(toHex('k3'))]),
      registry,
      'NotIssuerControllerOrAdmin',
    );
    await a.revertWithCustomError(
      registry.write.setIssuerController([ID, zeroAddress]),
      registry,
      'InvalidAddress',
    );
  });

  it('C-16 every state-changing function emits its event with exact arguments', async () => {
    const ctrl = getAddress(controller!.account.address);
    await a.emitWithArgs(register(), registry, 'IssuerRegistered', [ID, ctrl, URI, K1]);
    await a.emitWithArgs(
      registry.write.setIssuerActive([ID, false]),
      registry,
      'IssuerActiveChanged',
      [ID, false],
    );
    await a.emitWithArgs(
      registry.write.setIssuerActive([ID, true]),
      registry,
      'IssuerActiveChanged',
      [ID, true],
    );
    await a.emitWithArgs(
      registry.write.setIssuerController([ID, ctrl]),
      registry,
      'IssuerControllerChanged',
      [ID, ctrl],
    );
    const c = await as(controller);
    await a.emitWithArgs(c.write.addKey([ID, K2]), registry, 'KeyAdded', [ID, K2]);
    const next = (await blockTime()) + 100n;
    await networkHelpers.time.setNextBlockTimestamp(next);
    await a.emitWithArgs(c.write.retireKey([ID, K2]), registry, 'KeyRetired', [ID, K2, next]);
    await a.emitWithArgs(c.write.markKeyCompromised([ID, K2]), registry, 'KeyCompromised', [
      ID,
      K2,
    ]);
    await a.emitWithArgs(
      c.write.setStatusAnchor([ID, LIST, DIGEST, 1n]),
      registry,
      'StatusAnchorUpdated',
      [ID, LIST, DIGEST, 1n],
    );
  });
});
