import type { PinnedRoot } from './pdf-roots';

/**
 * Roots of the Indian PKI, downloaded from https://cca.gov.in/root_certificate.html on 22 December
 * 2026. The roots of 2014 and 2015 are expired and stay for files signed in their time.
 */
export const CCA_CERTIFICATES: readonly PinnedRoot[] = [
  {
    id: 'cca-2022',
    file: 'CCAIndia2022.cer',
    sha256:
      '9A:3F:D3:17:67:98:E8:42:DD:CB:12:C2:62:F1:1C:FA:CC:A7:0A:8B:84:C6:EA:6F:DA:30:84:2A:95:A9:4C:D8',
    // The issuer of the DigiLocker signer and its parent; see `certs/intermediates/README.md`.
    intermediates: [
      {
        file: 'prodigisign_ca_dsc_2022.cer',
        sha256:
          '42:8D:BA:4D:97:9E:B5:0C:FB:E3:AE:E9:E8:9F:74:76:01:18:85:85:23:71:5F:D2:91:F8:52:E6:5F:4C:73:0F',
      },
      {
        file: 'prodigisign_ca_2022.cer',
        sha256:
          'B3:A0:D1:65:17:3A:07:18:C5:A8:D2:01:04:BD:34:A6:A7:4A:21:70:40:53:F3:AF:25:EC:A7:80:DC:73:62:1D',
      },
    ],
  },
  {
    id: 'cca-2022-spl',
    file: 'CCAIndia2022SPL.cer',
    sha256:
      'B7:24:68:9B:79:B2:EF:94:21:EF:8F:5C:C7:33:EB:09:38:51:B1:70:EE:71:51:77:00:5A:09:F2:26:D8:C9:1A',
  },
  {
    id: 'cca-2014',
    file: 'CCAIndia2014.cer',
    sha256:
      '60:10:9B:C6:C3:83:28:59:8A:11:2C:7A:25:E3:8B:0F:23:E5:A7:51:1C:B8:15:FB:64:E0:C4:FF:05:DB:7D:F7',
  },
  {
    id: 'cca-2015-spl',
    file: 'CCAIndia2015.cer',
    sha256:
      'C3:4C:5D:F5:30:80:07:8F:FE:45:B2:1A:7F:60:04:69:91:72:04:F4:F0:29:3F:1D:72:09:39:3E:52:65:C0:4F',
  },
];
