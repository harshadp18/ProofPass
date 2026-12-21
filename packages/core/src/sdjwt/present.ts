import { CompactSign, type JWK } from 'jose';
import { utf8Encode } from '../encoding';
import { sha256B64uAscii } from '../hash';
import { importEs256 } from '../keys';
import { decodeDisclosure } from './disclosure';
import { SdJwtError } from './errors';
import { splitCredential } from './parse';

export interface PresentInput {
  credential: string;
  disclose: string[];
  holderPrivateJwk: JWK;
  audience: string;
  nonce: string;
  /** Seconds since epoch. */
  now: number;
}

export const KB_JWT_TYP = 'kb+jwt';

/** Names of the claims a stored credential can disclose. */
export async function credentialClaimNames(credential: string): Promise<string[]> {
  const { disclosures } = splitCredential(credential);
  return Promise.all(disclosures.map(async (d) => (await decodeDisclosure(d)).name));
}

/** §5.5. */
export async function createPresentation(input: PresentInput): Promise<string> {
  const { issuerJwt, disclosures } = splitCredential(input.credential);
  const decoded = await Promise.all(disclosures.map(decodeDisclosure));
  const wanted = new Set(input.disclose);
  const selected = decoded.filter((d) => wanted.has(d.name));
  for (const name of wanted) {
    if (!selected.some((d) => d.name === name))
      throw new SdJwtError('DISCLOSURE_NOT_AVAILABLE', name);
  }
  const presentedSdJwt = `${issuerJwt}~${selected.map((d) => `${d.encoded}~`).join('')}`;
  const sdHash = await sha256B64uAscii(presentedSdJwt);
  const kb = await new CompactSign(
    utf8Encode(
      JSON.stringify({ iat: input.now, aud: input.audience, nonce: input.nonce, sd_hash: sdHash }),
    ),
  )
    .setProtectedHeader({ alg: 'ES256', typ: KB_JWT_TYP })
    .sign(await importEs256(input.holderPrivateJwk));
  return presentedSdJwt + kb;
}
