/** Signs the text of a test QR code as a compact JWS (F-30). Never part of an app. */
import { sign, type KeyObject } from 'node:crypto';

const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

export function signQr(
  payload: object,
  key: KeyObject,
  kid: string,
  alg: string = key.asymmetricKeyType === 'rsa' ? 'RS256' : 'ES256',
): string {
  const text = `${part({ alg, kid })}.${part(payload)}`;
  const signature = sign('sha256', Buffer.from(text), { key, dsaEncoding: 'ieee-p1363' });
  return `${text}.${signature.toString('base64url')}`;
}
