/** SPEC §9.29.5. */
export interface GateAdapter {
  /** Matches an `EXT_SITES` row. */
  id: string;
  /** Null unless exactly one gate is found. */
  detect(doc: Document): Gate | null;
}

export interface Gate {
  root: HTMLElement;
  /** Where the ProofPass button goes. */
  mountPoint: HTMLElement;
  /** Clicks the site's own Yes control. */
  confirm(): void;
  afterConfirmHint: string | null;
}
