/** Encrypted wallets on the server (DV-80). The server can't read a vault and holds no username. */
import { z } from 'zod';
import { normalUsername } from '../username';
import { B64u43, Id22, Uuid } from './common';

/** 2 MiB of ciphertext as base64url. */
export const MAX_VAULT_CHARS = 2_796_203;
/** Body limit of the two routes that take a vault. */
export const MAX_VAULT_BODY_BYTES = 3 * 1024 * 1024;

/** Only the normal form: a client that skips `normalUsername` gets an error, not a second account. */
export const VaultUsername = z.string().refine((v) => normalUsername(v) === v);
/** Names the key settings, which are constants of the client. The server never sends numbers. */
export const VaultSuite = z.literal(1);
const Version = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const KeyEpoch = z.number().int().min(1).max(2_147_483_647);
/** 12 bytes. */
const Iv = z.string().regex(/^[A-Za-z0-9_-]{16}$/);
/** The vault key: 32 bytes and the tag of AES-GCM. */
export const WrappedKey = z.strictObject({
  iv: Iv,
  ct: z.string().regex(/^[A-Za-z0-9_-]{64}$/),
});
export const VaultBox = z.strictObject({
  iv: Iv,
  ct: z
    .string()
    .min(22)
    .max(MAX_VAULT_CHARS)
    .regex(/^[A-Za-z0-9_-]+$/),
});

export const VaultParamsRequest = z.strictObject({ username: VaultUsername });
export const VaultParamsResponse = z.object({ suite: VaultSuite, salt: Id22 });

export const VaultSignupRequest = z.strictObject({
  username: VaultUsername,
  suite: VaultSuite,
  salt: Id22,
  authKey: B64u43,
  vaultId: Uuid,
  keyEpoch: z.literal(1),
  wrapped: WrappedKey,
  box: VaultBox,
});
export const VaultLoginRequest = z.strictObject({ username: VaultUsername, authKey: B64u43 });
export const VaultResponse = z.object({
  vaultId: Uuid,
  suite: VaultSuite,
  salt: Id22,
  keyEpoch: KeyEpoch,
  wrapped: WrappedKey,
  version: Version,
  box: VaultBox,
});
/** `box` is sealed for version `baseVersion + 1`. */
export const VaultPutRequest = z.strictObject({ baseVersion: Version, box: VaultBox });
export const VaultVersionResponse = z.object({ version: Version });
export const VaultRekeyRequest = z.strictObject({
  currentAuthKey: B64u43,
  suite: VaultSuite,
  salt: Id22,
  authKey: B64u43,
  /** The present epoch and one. */
  keyEpoch: KeyEpoch.min(2),
  wrapped: WrappedKey,
});
export const VaultDeleteRequest = z.strictObject({ authKey: B64u43 });

export type VaultParamsResponse = z.infer<typeof VaultParamsResponse>;
export type VaultSignupRequest = z.infer<typeof VaultSignupRequest>;
export type VaultLoginRequest = z.infer<typeof VaultLoginRequest>;
export type VaultResponse = z.infer<typeof VaultResponse>;
export type VaultPutRequest = z.infer<typeof VaultPutRequest>;
export type VaultVersionResponse = z.infer<typeof VaultVersionResponse>;
export type VaultRekeyRequest = z.infer<typeof VaultRekeyRequest>;
