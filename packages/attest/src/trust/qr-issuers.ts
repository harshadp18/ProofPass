/**
 * Keys whose signed QR codes ProofPass accepts (F-30, SPEC §9.27.1). Neither DigiLocker nor a school
 * board publishes a key for the codes on its marksheets, so only our demo board is here. A real one is
 * added with its official key, never from a code that somebody sent.
 */
import { createPublicKey, type KeyObject } from 'node:crypto';
import type { Evidence } from '../verdict';
import type { ReadCertificate } from './anchors';

export interface QrIssuer {
  /** `kid` in the header of the code. */
  kid: string;
  label: string;
  board: string;
  evidence: Evidence;
  key: KeyObject;
}

export const DEMO_QR_KEY = 'demo/marksheet-qr.pub.pem';
export const DEMO_QR_KID = 'demo-state-board-qr-1';

export const loadQrIssuers = (
  read: ReadCertificate,
  options: { trustDemoCa: boolean },
): QrIssuer[] =>
  options.trustDemoCa
    ? [
        {
          kid: DEMO_QR_KID,
          label: 'Demo State Board',
          board: 'Demo State Board',
          evidence: 'TEST',
          key: createPublicKey(Buffer.from(read(DEMO_QR_KEY))),
        },
      ]
    : [];
