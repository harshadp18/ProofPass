/** The worker: listeners only. The rules are in flow.ts. */
import type { JWK } from '@proofpass/core';
import { isStrict } from '../shared/settings';
import { createFlow } from './flow';

/** Filled in by build.mjs. Neither is secret. */
declare const __PLATFORM_ORIGIN__: string;
declare const __RECEIPT_PUBLIC_JWK__: JWK;

const flow = createFlow({
  runtimeId: chrome.runtime.id,
  platformOrigin: __PLATFORM_ORIGIN__,
  receiptKey: __RECEIPT_PUBLIC_JWK__,
  tabs: chrome.tabs,
  storage: chrome.storage.session,
  strict: () => isStrict(chrome.storage.local),
  setTitle: (tabId, title) => void chrome.action.setTitle({ tabId, title }),
  fetch: (...args) => fetch(...args),
  now: Date.now,
});

chrome.runtime.onMessage.addListener((message: unknown, sender, respond) => {
  void flow.onMessage(message, sender).then(respond);
  return true; // The answer comes later.
});
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.url) void flow.onWalletUrl(tabId, change.url);
});
chrome.tabs.onRemoved.addListener((tabId) => void flow.onTabRemoved(tabId));
