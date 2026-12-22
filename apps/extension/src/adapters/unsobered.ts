/** https://unsobered.com, as the page was on 22 December 2026 (SPEC §9.29.5). */
import type { GateAdapter } from './types';

const QUESTION = /^are you of legal drinking age\?$/i;
const norm = (s: string | null) => (s ?? '').replace(/\s+/g, ' ').trim();

export const unsobered: GateAdapter = {
  id: 'unsobered',
  detect(doc) {
    const heads = [...doc.querySelectorAll<HTMLElement>('h1,h2,h3')].filter((h) =>
      QUESTION.test(norm(h.textContent)),
    );
    if (heads.length !== 1) return null;
    const root = heads[0]!.parentElement;
    // A gate that asks for a birth date is not a Yes/No gate (D-34).
    if (!root || root.querySelector('select,input[type=date]')) return null;
    const yes = [...root.querySelectorAll('button')].filter((b) => norm(b.textContent) === 'Yes');
    if (yes.length !== 1) return null;
    return { root, mountPoint: root, confirm: () => yes[0]!.click(), afterConfirmHint: null };
  },
};
