import { describe, expect, it } from 'vitest';
import {
  SdJwtError,
  createPresentation,
  credentialClaimNames,
  sha256B64uAscii,
} from '../src/index';
import { AUD, NONCE, NOW, decodePart, issue, setup } from './helpers';

describe('presentation (§5.5)', () => {
  it('keeps only chosen disclosures and binds sd_hash, aud, nonce, iat', async () => {
    const s = await setup();
    const cred = await issue(s);
    expect(await credentialClaimNames(cred)).toContain('ageOver18');
    const pres = await createPresentation({
      credential: cred,
      disclose: ['currentStudent'],
      holderPrivateJwk: s.holder.privateJwk,
      audience: AUD,
      nonce: NONCE,
      now: NOW,
    });
    const parts = pres.split('~');
    expect(parts).toHaveLength(3);
    const kb = parts[2]!;
    expect(decodePart(kb, 0)).toEqual({ alg: 'ES256', typ: 'kb+jwt' });
    const presented = pres.slice(0, pres.length - kb.length);
    expect(decodePart(kb, 1)).toEqual({
      iat: NOW,
      aud: AUD,
      nonce: NONCE,
      sd_hash: await sha256B64uAscii(presented),
    });
  });
  it('zero disclosures gives jwt~kb', async () => {
    const s = await setup();
    const pres = await createPresentation({
      credential: await issue(s),
      disclose: [],
      holderPrivateJwk: s.holder.privateJwk,
      audience: AUD,
      nonce: NONCE,
      now: NOW,
    });
    expect(pres.split('~')).toHaveLength(2);
  });
  it('throws DISCLOSURE_NOT_AVAILABLE for a missing claim', async () => {
    const s = await setup();
    await expect(
      createPresentation({
        credential: await issue(s),
        disclose: ['sgpa'],
        holderPrivateJwk: s.holder.privateJwk,
        audience: AUD,
        nonce: NONCE,
        now: NOW,
      }),
    ).rejects.toMatchObject({ code: 'DISCLOSURE_NOT_AVAILABLE' } satisfies Partial<SdJwtError>);
  });
});
