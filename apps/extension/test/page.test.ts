// @vitest-environment jsdom
/** What the extension does in the page: TX-02, TX-08 and the lock of "Yes" (SPEC §9.29.5, DV-55). */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { unsobered } from '../src/adapters/unsobered';
import { gateButton, lockYes, unlockYes } from '../src/content/ui';

const gate = (inner = '', title = 'Are you of legal drinking age?') =>
  `<section><h2>${title}</h2><p><button>Yes</button> <button>No</button></p>${inner}</section>`;
const detect = (html: string) => {
  document.body.innerHTML = html;
  return unsobered.detect(document);
};
beforeEach(() => void (document.body.innerHTML = ''));

describe('TX-08 the adapter', () => {
  it('finds exactly one Yes/No gate', () => {
    const found = detect(`<main>Articles <button>Yes</button></main>${gate()}`);
    expect(found?.yes.textContent).toBe('Yes');
    expect(found?.root.tagName).toBe('SECTION');
    expect(found?.root.contains(found.yes)).toBe(true);
    expect(detect(gate('', ' ARE you of   legal\n drinking age? '))).not.toBeNull();
  });

  it.each([
    ['no gate', '<main><h2>Drinks</h2><button>Yes</button></main>'],
    ['two gates', gate() + gate()],
    ['another question', gate('', 'Do you accept cookies?')],
    ['a longer question', gate('', 'Are you of legal drinking age? Read more')],
    ['a list for the birth year', gate('<select><option>2001</option></select>')],
    ['a date field', gate('<input type="date">')],
    ['two Yes buttons', gate('<button>Yes</button>')],
    ['no Yes button', gate().replace('>Yes<', '>Enter<')],
  ])('answers null for %s', (_name, html) => expect(detect(html)).toBeNull());
});

it('TX-02: a click made by a script starts nothing', () => {
  const onVerify = vi.fn();
  const { element } = gateButton(document, 'Over 21', onVerify);
  document.body.append(element);
  const button = element.shadowRoot!.querySelector('button')!;
  button.click();
  button.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  element.click();
  expect(onVerify).not.toHaveBeenCalled();
  // The label stays, so no flow is shown as started. The trusted click is TE-22.
  expect(button.textContent).toBe('Verify with ProofPass (21+)');
});

it('a locked Yes ignores a click, and works again after the proof', () => {
  const { yes } = detect(gate())!;
  const clicked = vi.fn();
  yes.addEventListener('click', clicked);
  lockYes(yes);
  yes.click();
  expect(clicked).not.toHaveBeenCalled();
  unlockYes(yes);
  yes.click();
  expect(clicked).toHaveBeenCalledTimes(1);
});
