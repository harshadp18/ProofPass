/** Trust anchors for Aadhaar Secure QR codes (SPEC §5.14.5). */
import { createPublicKey, X509Certificate } from 'node:crypto';
import type { ReadCertificate, TrustAnchor } from './anchors';

export interface PinnedCertificate {
  /** File name in `certs/uidai/`. */
  file: string;
  /** Output of `openssl x509 -noout -fingerprint -sha256`, for example `E0:30:4B:…`. */
  sha256: string;
}

/**
 * Official certificates, downloaded by the team from https://uidai.gov.in/en/data-and-download on
 * 22 December 2026. Most are expired and stay trusted: old cards stay in use, so never remove one.
 */
export const UIDAI_CERTIFICATES: readonly PinnedCertificate[] = [
  {
    file: 'uidai_offline_publickey_2026.cer',
    sha256:
      'E0:30:4B:9E:61:EE:36:40:EC:DD:AE:2D:B4:B6:17:F2:E2:67:8F:57:DB:C2:82:6C:2F:86:AC:5C:04:F2:77:DF',
  },
  {
    file: 'uidai_offline_publickey_17022026.cer',
    sha256:
      '00:57:3C:69:2C:F0:4F:BE:E1:13:AE:5F:D5:2F:2A:65:4D:36:1B:F8:EE:4D:06:C4:60:08:90:6B:36:DF:81:69',
  },
  {
    file: 'uidai_offline_publickey_26022021.cer',
    sha256:
      'E0:F0:F8:69:D3:2E:FC:7E:80:FA:E2:22:37:17:A5:6D:CF:8B:61:6F:82:0B:54:2A:49:E5:BD:5A:BF:1C:0F:7D',
  },
  {
    file: 'uidai_auth_sign_Prod_2026.cer',
    sha256:
      'BE:77:4A:BF:3D:E0:6E:5C:FB:A6:82:D3:E0:6D:00:0D:95:FF:6C:C3:CE:72:B3:9C:18:A1:9F:E5:7D:C8:17:FD',
  },
  {
    file: 'uidai_auth_sign_prod_2023.cer',
    sha256:
      '7F:72:17:58:2A:4D:7D:71:1C:4C:A4:16:8E:B2:22:57:3B:DF:08:4A:7A:DE:D8:F8:D0:C8:5C:47:A5:45:92:3B',
  },
  {
    file: 'uidai_12_06_18_cer.cer',
    sha256:
      '49:E2:98:53:22:43:CE:28:E2:63:3A:7E:4F:40:3D:9C:A7:8C:BF:DA:8B:3B:BD:E7:03:24:83:72:73:BA:4D:31',
  },
  {
    file: 'uidai_prod_cdup.cer',
    sha256:
      'FC:F3:1A:3F:89:21:16:15:EB:D5:D4:49:AC:33:D8:D3:81:F6:54:D2:E2:D1:50:37:D5:CC:8D:4A:EB:72:F8:36',
  },
];

export const AADHAAR_TEST_KEY = 'demo/aadhaar-test.pub.pem';

/** Throws when a file is missing or differs from its fingerprint, so the server does not start. */
export function loadAadhaarAnchors(
  read: ReadCertificate,
  options: { trustTestKey: boolean },
  pinned: readonly PinnedCertificate[] = UIDAI_CERTIFICATES,
): TrustAnchor[] {
  const anchors = pinned.map(({ file, sha256 }): TrustAnchor => {
    const certificate = new X509Certificate(read(`uidai/${file}`));
    if (certificate.fingerprint256 !== sha256.toUpperCase())
      throw new Error(`Certificate ${file} does not match its pinned SHA-256 fingerprint`);
    return { label: 'UIDAI', evidence: 'OFFICIAL', key: certificate.publicKey };
  });
  if (options.trustTestKey)
    anchors.push({
      label: 'ProofPass test key',
      evidence: 'TEST',
      key: createPublicKey(Buffer.from(read(AADHAAR_TEST_KEY))),
    });
  return anchors;
}
