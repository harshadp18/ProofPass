/** The parts that the extension adds to a page, each in its own shadow root (SPEC §9.29.6). */

const CSS = `
:host { all: initial; }
* { box-sizing: border-box; font-family: Inter, system-ui, -apple-system, "Segoe UI", sans-serif; }
.gate { display: flex; flex-direction: column; align-items: center; gap: 12px; margin: 16px auto 0; max-width: 360px; }
button { min-height: 44px; padding: 0 20px; border: 1px solid #2f5bea; border-radius: 8px; background: #2f5bea;
  color: #fff; font-size: 14px; font-weight: 600; cursor: pointer; box-shadow: 0 1px 2px rgb(26 26 26 / 0.08); }
button:hover { filter: brightness(0.94); }
button:focus-visible { outline: 2px solid #2f5bea; outline-offset: 2px; }
button:disabled { opacity: 0.55; cursor: default; filter: none; }
.panel { width: 100%; padding: 12px 16px; border: 1px solid rgb(179 38 30 / 0.3); border-radius: 12px;
  background: #fff; color: #b3261e; font-size: 14px; line-height: 20px; text-align: left; }
.badge { position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; max-width: 340px; padding: 14px 16px;
  border: 1px solid rgb(26 26 26 / 0.12); border-radius: 12px; background: #fff; color: #1a1a1a;
  font-size: 14px; line-height: 20px; box-shadow: 0 12px 36px rgb(26 26 26 / 0.14); }
.badge b { display: block; color: #1a6b3a; }
`;

function host(doc: Document, name: string): { element: HTMLElement; root: ShadowRoot } {
  const element = doc.createElement(name);
  const root = element.attachShadow({ mode: 'open' });
  const style = doc.createElement('style');
  style.textContent = CSS;
  root.append(style);
  return { element, root };
}

export interface GateButton {
  element: HTMLElement;
  waiting(): void;
  /** Shows why the gate stays closed; the button works again. */
  denied(text: string): void;
}

export function gateButton(doc: Document, claimLabel: string, onVerify: () => void): GateButton {
  const age = /\d+/.exec(claimLabel)![0];
  const { element, root } = host(doc, 'proofpass-gate');
  const box = doc.createElement('div');
  box.className = 'gate';
  const button = doc.createElement('button');
  button.type = 'button';
  const label = `Verify with ProofPass (${age}+)`;
  button.textContent = label;
  const panel = doc.createElement('div');
  panel.className = 'panel';
  panel.setAttribute('role', 'alert');
  panel.hidden = true;
  box.append(button, panel);
  root.append(box);
  const show = (working: boolean, text: string | null) => {
    button.disabled = working;
    button.textContent = working ? 'Continue in the wallet tab…' : label;
    panel.hidden = text === null;
    panel.textContent = text;
  };
  button.addEventListener('click', (event) => {
    // Scripts of the page cannot start a flow.
    if (event.isTrusted) onVerify();
  });
  return {
    element,
    waiting: () => show(true, null),
    denied: (text) => show(false, text),
  };
}

/** "Yes" alone no longer answers the gate; "No" stays as it is. */
export function lockYes(yes: HTMLButtonElement): void {
  yes.disabled = true;
  yes.title = 'Verify with ProofPass to continue';
  yes.style.opacity = '0.45';
  yes.style.cursor = 'not-allowed';
}
export function unlockYes(yes: HTMLButtonElement): void {
  yes.disabled = false;
  yes.title = '';
  yes.style.opacity = '';
  yes.style.cursor = '';
}

const BADGE_MS = 8_000;
export function showBadge(doc: Document, claimLabel: string, hint: string | null): void {
  const { element, root } = host(doc, 'proofpass-badge');
  const badge = doc.createElement('div');
  badge.className = 'badge';
  badge.setAttribute('role', 'status');
  const title = doc.createElement('b');
  title.textContent = `ProofPass checked: ${claimLabel} ✓.`;
  badge.append(title, "The extension answered this site's question for you.");
  if (hint) badge.append(` ${hint}`);
  root.append(badge);
  doc.body.append(element);
  setTimeout(() => element.remove(), BADGE_MS);
}
