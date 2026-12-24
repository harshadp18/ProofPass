/** The part of this package that runs in the wallet. It checks no signature and proves nothing. */
export { namesUidai, paperOf, type Paper, type PaperKind } from './documents/facts';
export { nameInClaims, nameInSecureQr, nameInSignedQr, nameOnPage } from './documents/holder';
export {
  maskNumbers,
  pageOfWords,
  scannedPaper,
  type ScannedField,
  type ScannedPaper,
  type ScannedWord,
} from './documents/scan';
export { MAX_PAGES, pageCollector, type PageText } from './marksheet/rows';
