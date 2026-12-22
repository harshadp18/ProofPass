/** Builds synthetic Secure QR texts for fixtures and tests. All data is invented. */
import { createHash, sign, type KeyObject } from 'node:crypto';
import { deflateSync, gzipSync } from 'node:zlib';

export interface Person {
  name: string;
  dob: string;
  gender: string;
  state: string;
  /** Digits of the invented reference ID. */
  reference?: string;
}
/** `V1` is the layout without a marker. */
export type Marker = `V${number}`;

const DELIMITER = Buffer.from([0xff]);

/** Fixed bytes that do not compress, like the photo of a real code. */
const photo = (size: number) => {
  const blocks: Buffer[] = [];
  for (let i = 0; i * 32 < size; i++)
    blocks.push(createHash('sha256').update(`proofpass fixture photo ${i}`).digest());
  return Buffer.concat(blocks).subarray(0, size);
};

export function buildBody(person: Person, marker: Marker = 'V2', photoBytes = 780): Buffer {
  const fields = [
    ...(marker === 'V1' ? [] : [marker]),
    '0',
    person.reference ?? '000020260101120000000',
    person.name,
    person.dob,
    person.gender,
    'C/O Demo Parent',
    'Demo District',
    'Demo Landmark',
    '0',
    'Demo Location',
    '000000',
    'Demo Post Office',
    person.state,
    'Demo Street',
    'Demo Subdistrict',
    'Demo Town',
    ...(marker === 'V1' ? [] : ['0000']),
  ];
  const text = fields.flatMap((f) => [Buffer.from(f, 'latin1'), DELIMITER]);
  const trailing = marker === 'V5' ? [Buffer.from([1, 2, 3, 0xff, 4])] : [];
  return Buffer.concat([...text, photo(photoBytes), ...trailing]);
}

export const signBody = (body: Buffer, key: KeyObject): Buffer =>
  Buffer.concat([body, sign('RSA-SHA256', body, key)]);

export function toText(signed: Buffer, format: 'gzip' | 'zlib' = 'gzip'): string {
  const packed = format === 'gzip' ? gzipSync(signed, { level: 9 }) : deflateSync(signed);
  // The gzip header names the operating system; a fixed value gives the same bytes everywhere.
  if (format === 'gzip') packed[9] = 0xff;
  return BigInt(`0x${packed.toString('hex')}`).toString();
}

export const buildText = (person: Person, key: KeyObject, marker?: Marker): string =>
  toText(signBody(buildBody(person, marker), key));

/** Changes text inside the signed body, keeps the signature and packs it again. */
export function tamper(signed: Buffer, from: string, to: string): Buffer {
  const at = signed.indexOf(from, 0, 'latin1');
  if (at === -1 || from.length !== to.length) throw new Error('nothing to change');
  const copy = Buffer.from(signed);
  copy.write(to, at, 'latin1');
  return copy;
}
