/** The signer of an Aadhaar PDF. Its text is recognised in `facts.ts`. */
import { normaliseName } from '../trust/signers';

const SIGNERS = ['UNIQUE IDENTIFICATION AUTHORITY OF INDIA', 'UIDAI'];

export const isAadhaarSigner = (organisation: string): boolean =>
  SIGNERS.includes(normaliseName(organisation));
