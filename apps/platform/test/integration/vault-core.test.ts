/** Keys, encryption and merging of a synced wallet (DV-80). No database is used here. */
import { randomB64u, randomBytes } from "@proofpass/core";
import { describe, expect, it } from "vitest";
import * as core from "@/lib/wallet/vault-core";
import type { VaultPlain } from "@/lib/wallet/vault";
import vector from "./vault-core.vector.json";

const PASSPHRASE = "correct horse orbit lantern";
const meta = { suite: 1, vaultId: crypto.randomUUID() as string, keyEpoch: 1, version: 7 };
const derive = (name: string, passphrase: string, salt: string) => core.deriveKeys(name, passphrase, salt, 1);
async function newVault() {
  const salt = randomB64u(16);
  const { authKey, wrapKey } = await derive("alex", PASSPHRASE, salt);
  const wrapped = await core.wrapVaultKey(randomBytes(32), wrapKey, meta);
  return { salt, authKey, wrapKey, wrapped, key: await core.unwrapVaultKey(wrapped, wrapKey, meta) };
}
/** Another first byte. */
const changed = ({ iv, ct }: core.Box): core.Box => ({ iv, ct: (ct[0] === "A" ? "B" : "A") + ct.slice(1) });

describe("the format", () => {
  it("opens what the tested reference code of the plan wrote", async () => {
    const { salt, vaultId, wrapped, box } = vector;
    // Decomposed letters and a space at the end: neither may change the result.
    const { authKey, wrapKey } = await derive("harshad.p", "Cafe\u0301 horse orbit lantern ", salt);
    expect(authKey).toBe(vector.authKey);
    const key = await core.unwrapVaultKey(wrapped, wrapKey, { suite: 1, vaultId, keyEpoch: 1 });
    expect(await core.open(box, key, { vaultId, version: 7 })).toEqual({
      ...core.emptyVault(),
      mailboxes: { "https://a.example": "x" },
      removed: { gone: true },
    });
  });

  it("gives the same keys for every form of a name and passphrase, and others for anything else", async () => {
    const salt = randomB64u(16);
    const auth = async (name: string, passphrase: string, s = salt) =>
      (await derive(name, passphrase, s)).authKey;
    const one = await auth("harshad.p", "Caf\u00e9 orbit lantern");
    expect(await auth(" @Harshad.P", "Cafe\u0301 orbit lantern")).toBe(one);
    for (const other of [
      await auth("harshad.p", "Caf\u00e9 orbit lantern "),
      await auth("harshad-p", "Caf\u00e9 orbit lantern"),
      await auth("harshad.p", "Caf\u00e9 orbit lantern", randomB64u(16)),
    ])
      expect(other).not.toBe(one);
  });

  it("refuses an unknown suite, a short salt and a wallet email", async () => {
    const salt = randomB64u(16);
    for (const suite of [0, 2, "constructor" as unknown as number])
      await expect(core.deriveKeys("alex", PASSPHRASE, salt, suite)).rejects.toThrow("UNSUPPORTED_VAULT");
    await expect(derive("alex", PASSPHRASE, randomB64u(15))).rejects.toThrow("UNSUPPORTED_VAULT");
    await expect(derive("student001@demo.proofpass", PASSPHRASE, salt)).rejects.toThrow("BAD_USERNAME");
  });

  it("wraps the same vault key again for a new passphrase, and the old one opens nothing any more", async () => {
    const { wrapKey, wrapped, key } = await newVault();
    const box = await core.seal(core.emptyVault(), key, meta);
    const next = await derive("alex", `${PASSPHRASE} new`, randomB64u(16));
    const nextMeta = { ...meta, keyEpoch: 2 };
    const from = { wrapKey, meta };
    const to = { wrapKey: next.wrapKey, meta: nextMeta };
    const again = await core.rewrapVaultKey(wrapped, from, to);
    const same = await core.unwrapVaultKey(again, next.wrapKey, nextMeta);
    expect(await core.open(box, same, meta)).toEqual(core.emptyVault());
    await expect(core.unwrapVaultKey(again, wrapKey, nextMeta)).rejects.toThrow();
    await expect(core.unwrapVaultKey(again, next.wrapKey, meta)).rejects.toThrow();
    // A wrong present passphrase gives no key that could be stored.
    await expect(core.rewrapVaultKey(wrapped, { wrapKey: next.wrapKey, meta }, to)).rejects.toThrow();
  });

  it("opens the half for a reload only with its secret, for its own account, and never as an exportable key", async () => {
    const { key, raw } = await core.importRaw(randomBytes(32));
    const secret = randomB64u(32);
    const half = await core.sealForReload(raw, secret, "account");
    const again = await core.openAfterReload(half, secret, "account");
    expect(again.extractable).toBe(false);
    const box = await core.seal(core.emptyVault(), key, meta);
    expect(await core.open(box, again, meta)).toEqual(core.emptyVault());
    for (const attempt of [
      () => core.openAfterReload(half, randomB64u(32), "account"),
      () => core.openAfterReload(half, secret, "another"),
      () => core.openAfterReload(changed(half), secret, "account"),
      () => core.sealForReload(raw, randomB64u(16), "account"),
    ])
      await expect(attempt()).rejects.toThrow();
  });

  it("opens a vault only unchanged, for its own id, version and place", async () => {
    const { key } = await newVault();
    const plain = { ...core.emptyVault(), mailboxes: { a: "b" } };
    const box = await core.seal(plain, key, meta);
    expect(await core.open(box, key, meta)).toEqual(plain);
    const local = await core.seal(plain, key, meta, "local");
    for (const attempt of [
      () => core.open(changed(box), key, meta),
      () => core.open(box, key, { ...meta, version: 8 }),
      () => core.open(box, key, { ...meta, vaultId: crypto.randomUUID() }),
      () => core.open(box, key, meta, "local"),
      () => core.open(local, key, meta, "server"),
    ])
      await expect(attempt()).rejects.toThrow();
  });

  it("unwraps the key only with the right passphrase, id and epoch", async () => {
    const { salt, wrapKey, wrapped } = await newVault();
    const wrong = await derive("alex", `${PASSPHRASE}s`, salt);
    for (const attempt of [
      () => core.unwrapVaultKey(wrapped, wrong.wrapKey, meta),
      () => core.unwrapVaultKey(changed(wrapped), wrapKey, meta),
      () => core.unwrapVaultKey(wrapped, wrapKey, { ...meta, keyEpoch: 2 }),
      () => core.unwrapVaultKey(wrapped, wrapKey, { ...meta, vaultId: crypto.randomUUID() }),
    ])
      await expect(attempt()).rejects.toThrow();
  });

  it("hides the exact size, and never uses an iv twice", async () => {
    const { key } = await newVault();
    const sizes = [1, 50, 3000].map((n) => ({ ...core.emptyVault(), mailboxes: { a: "x".repeat(n) } }));
    const boxes = await Promise.all(sizes.map((plain) => core.seal(plain, key, meta)));
    expect(new Set(boxes.map((b) => b.ct.length)).size).toBe(1);
    expect(new Set(boxes.map((b) => b.iv)).size).toBe(3);
  });
});

describe("merge", () => {
  const pick = (n: number) => randomBytes(1)[0]! % n;
  const time = () => `2026-12-26T10:00:0${pick(4)}.000Z`;
  /** Few ids and times, so that every kind of clash occurs. */
  function randomVault(): VaultPlain {
    const some = <T>(prefix: string, make: (id: string) => T): T[] =>
      Array.from({ length: 5 }, (_, i) => `${prefix}${i}`)
        .filter(() => pick(2))
        .map(make);
    const items = {
      credentials: some("c", (id) => ({ id, addedAt: time(), issuerName: `v${pick(2)}` })),
      scans: some("s", (id) => ({ id, addedAt: time() })),
      openRequests: some("o", (requestId) => ({ requestId, openedAt: time() })),
      receipts: some("r", (id) => ({ id, createdAt: time() })),
    } as unknown as Pick<VaultPlain, "credentials" | "scans" | "openRequests" | "receipts">;
    const removed = Object.fromEntries(
      [...some("c", String), ...some("s", String), ...some("o", String), ...some("r", String)]
        .filter(() => pick(3) === 0)
        .map((id) => [id, true as const]),
    );
    const mailboxes = Object.fromEntries(some("m", (id) => [id, `secret${pick(3)}`]));
    return { v: 3, removed, mailboxes, ...items };
  }
  const ids = (v: VaultPlain) => [
    ...[...v.credentials, ...v.scans, ...v.receipts].map((x) => x.id),
    ...v.openRequests.map((r) => r.requestId),
  ];

  it("ends the same on every device, loses nothing and revives nothing, in 5,000 random cases", () => {
    for (let i = 0; i < 5_000; i++) {
      const [a, b, c] = [randomVault(), randomVault(), randomVault()];
      const ab = core.merge(a, b);
      const text = JSON.stringify(ab);
      expect(JSON.stringify(core.merge(b, a))).toBe(text);
      expect(JSON.stringify(core.merge(ab, b))).toBe(text);
      expect(JSON.stringify(core.merge(core.merge(a, c), b))).toBe(JSON.stringify(core.merge(ab, c)));
      const removed = { ...a.removed, ...b.removed };
      expect(ab.removed).toEqual(removed);
      const expected = new Set([...ids(a), ...ids(b)].filter((id) => !Object.hasOwn(removed, id)));
      expect(ids(ab).sort()).toEqual([...expected].sort());
      expect(Object.keys(ab.mailboxes).sort()).toEqual(
        [...new Set([...Object.keys(a.mailboxes), ...Object.keys(b.mailboxes)])].sort(),
      );
    }
  });

  it("puts the newest first and does not see a difference in the order alone", () => {
    const item = (id: string, second: number) => ({ id, addedAt: `2026-12-26T10:00:0${second}.000Z` });
    const vault = (...scans: object[]) => ({ ...core.emptyVault(), scans }) as unknown as VaultPlain;
    const [one, two] = [vault(item("a", 1), item("b", 2)), vault(item("b", 2), item("a", 1))];
    expect(core.merge(one, core.emptyVault()).scans.map((s) => s.id)).toEqual(["b", "a"]);
    expect(core.sameVault(one, two)).toBe(true);
    expect(core.sameVault(one, vault(item("a", 1)))).toBe(false);
  });
});
