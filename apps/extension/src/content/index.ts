/** Runs on the supported sites only: finds the gate, adds the button, answers the gate. */
import { EXT_SITES } from '@proofpass/core/ext/sites';
import { CLAIM_LABELS } from '@proofpass/core/vct';
import type { GateAdapter } from '../adapters/types';
import { unsobered } from '../adapters/unsobered';
import { CANCELLED, FLOW_MS, HelloAnswer, ToContent, type ToWorker } from '../shared/messages';
import { gateButton, lockYes, showBadge, unlockYes } from './ui';

const WATCH_MS = 10_000;
const ADAPTERS: readonly GateAdapter[] = [unsobered];

const site = EXT_SITES.find((s) => s.origin === location.origin);
const adapter = ADAPTERS.find((a) => a.id === site?.adapterId);
if (site && adapter) run(adapter, CLAIM_LABELS[site.claim]!);

function run(gateAdapter: GateAdapter, claimLabel: string): void {
  const send = (message: ToWorker) => chrome.runtime.sendMessage(message);
  let timeout: ReturnType<typeof setTimeout> | undefined;

  const button = gateButton(document, claimLabel, () => {
    button.waiting();
    clearTimeout(timeout);
    timeout = setTimeout(() => button.denied(CANCELLED), FLOW_MS);
    void send({ t: 'PP_START', adapterId: gateAdapter.id });
  });

  /** The site may redraw its gate, which drops our button and gives a new, enabled Yes. */
  const mount = (): boolean => {
    const gate = gateAdapter.detect(document);
    if (!gate) return false;
    if (!gate.root.contains(button.element)) gate.mountPoint.append(button.element);
    if (!gate.yes.disabled) lockYes(gate.yes);
    return true;
  };
  let found = mount();
  const observer = new MutationObserver(() => {
    found = mount() || found;
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributeFilter: ['disabled'],
  });
  // A gate that was found stays locked, so it is watched until the proof is there.
  setTimeout(() => {
    if (found) return;
    observer.disconnect();
    void send({ t: 'PP_NO_GATE' });
  }, WATCH_MS);

  chrome.runtime.onMessage.addListener((raw: unknown, sender) => {
    const message = ToContent.safeParse(raw);
    if (sender.id !== chrome.runtime.id || !message.success) return;
    clearTimeout(timeout);
    if (message.data.t === 'PP_DENIED') {
      button.denied(message.data.text);
      return;
    }
    const gate = gateAdapter.detect(document);
    if (!gate) return;
    button.element.remove();
    observer.disconnect();
    unlockYes(gate.yes);
    gate.yes.click();
    showBadge(document, claimLabel, gate.afterConfirmHint);
  });

  void send({ t: 'PP_HELLO' }).then((answer) => {
    if (HelloAnswer.safeParse(answer).data?.cleared && !gateAdapter.detect(document))
      showBadge(document, claimLabel, null);
  });
}
