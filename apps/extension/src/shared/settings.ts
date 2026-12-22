/** Settings of this browser. Strict mode can only refuse more; it never opens a gate. */
const KEY = 'acceptTestEvidence';

type Storage = Pick<chrome.storage.StorageArea, 'get' | 'set'>;

/** Demo mode is the default. Any stored value except `true` counts as strict. */
export async function isStrict(storage: Storage): Promise<boolean> {
  const stored = await storage.get(KEY);
  return KEY in stored && stored[KEY] !== true;
}
export const setStrict = (storage: Storage, strict: boolean): Promise<void> =>
  storage.set({ [KEY]: !strict });
