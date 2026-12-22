/**
 * One verification, from the click to the answer (SPEC §9.29.4). The chrome API is passed in, so the
 * rules can be tested. State lives in `storage.session` only: the worker may stop at any time.
 */
import type { JWK } from '@proofpass/core';
import { ExtCreateResponse, ExtResultResponse } from '@proofpass/core/api/extension';
import { randomB64u43 } from '@proofpass/core/encoding';
import { EXT_SITES, type ExtSite } from '@proofpass/core/ext/sites';
import { secretHashHex } from '@proofpass/core/hash';
import { z } from 'zod';
import { CANCELLED, FLOW_MS, ToWorker, type HelloAnswer, type ToContent } from '../shared/messages';
import { decide, deny, FAILED, type Decision } from './receipt';

const Pending = z.object({
  requestId: z.string(),
  state: z.string(),
  nonce: z.string(),
  adapterId: z.string(),
  siteOrigin: z.string(),
  siteTabId: z.number(),
  createdAt: z.number(),
});
type Pending = z.infer<typeof Pending>;

export interface FlowDeps {
  runtimeId: string;
  platformOrigin: string;
  /** Public receipt key, pinned when the extension was built. */
  receiptKey: JWK;
  tabs: Pick<typeof chrome.tabs, 'create' | 'get' | 'update' | 'remove' | 'sendMessage'>;
  storage: Pick<chrome.storage.StorageArea, 'get' | 'set' | 'remove'>;
  /** Strict mode: only a genuine document clears (DV-55). Read at the decision. */
  strict: () => Promise<boolean>;
  setTitle: (tabId: number, title: string) => void;
  fetch: typeof fetch;
  now: () => number;
}

const flowKey = (walletTabId: number) => `flow:${walletTabId}`;
const clearedKey = (siteTabId: number) => `cleared:${siteTabId}`;
const originOf = (url: string | undefined): string | null => {
  try {
    return new URL(url ?? '').origin;
  } catch {
    return null;
  }
};

export function createFlow(deps: FlowDeps) {
  const { tabs, storage, platformOrigin } = deps;

  /** Changes to the pending flows run one after the other, so one flow finishes once. */
  let queue: Promise<unknown> = Promise.resolve();
  function inOrder<T>(work: () => Promise<T>): Promise<T> {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  }

  async function readFlow(walletTabId: number): Promise<Pending | null> {
    const key = flowKey(walletTabId);
    return Pending.safeParse((await storage.get(key))[key]).data ?? null;
  }
  /** Removes the record and returns it, if `accept` agrees. */
  const takeFlow = (walletTabId: number, accept: (flow: Pending) => boolean) =>
    inOrder(async () => {
      const flow = await readFlow(walletTabId);
      if (!flow || !accept(flow)) return null;
      await storage.remove(flowKey(walletTabId));
      return flow;
    });
  /** A new click replaces the old flow of the same site tab. */
  const dropFlowsOf = (siteTabId: number) =>
    inOrder(async () => {
      for (const [key, value] of Object.entries(await storage.get(null))) {
        const flow = key.startsWith('flow:') ? Pending.safeParse(value).data : undefined;
        if (flow?.siteTabId !== siteTabId) continue;
        await storage.remove(key);
        await tabs.remove(Number(key.slice('flow:'.length))).catch(() => undefined);
      }
    });

  async function post<T extends z.ZodType>(
    path: string,
    body: object,
    schema: T,
  ): Promise<z.output<T>> {
    const res = await deps.fetch(`${platformOrigin}/api/v1/ext/requests${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return schema.parse(await res.json());
  }

  /** The site a message comes from, as the browser reports it. Null for every other sender. */
  function siteOf(sender: chrome.runtime.MessageSender): ExtSite | null {
    if (sender.id !== deps.runtimeId || sender.frameId !== 0 || sender.tab?.id === undefined)
      return null;
    const origin = originOf(sender.url);
    return EXT_SITES.find((s) => s.origin === origin) ?? null;
  }

  /** Tells the site tab, but only while it still shows the site. */
  async function tell(siteTabId: number, siteOrigin: string, message: ToContent): Promise<boolean> {
    try {
      const tab = await tabs.get(siteTabId);
      if (originOf(tab.url) !== siteOrigin) return false;
      await tabs.sendMessage(siteTabId, message, { frameId: 0 });
      return true;
    } catch {
      return false;
    }
  }

  async function answer(flow: Pending, decision: Decision): Promise<void> {
    if (!decision.clear) {
      await tell(flow.siteTabId, flow.siteOrigin, { t: 'PP_DENIED', text: decision.text });
      return;
    }
    if (await tell(flow.siteTabId, flow.siteOrigin, { t: 'PP_CLEAR' }))
      await storage.set({ [clearedKey(flow.siteTabId)]: flow.siteOrigin });
  }

  async function start(site: ExtSite, tab: chrome.tabs.Tab): Promise<void> {
    const siteTabId = tab.id!;
    await dropFlowsOf(siteTabId);
    const [state, nonce] = [randomB64u43(), randomB64u43()];
    try {
      const { requestId } = await post(
        '',
        {
          adapterId: site.adapterId,
          siteOrigin: site.origin,
          state,
          nonceHash: await secretHashHex(nonce),
        },
        ExtCreateResponse,
      );
      const walletTab = await tabs.create({
        // Our own address, not the one in the response.
        url: `${platformOrigin}/wallet/r/${requestId}`,
        windowId: tab.windowId,
        index: tab.index + 1,
        openerTabId: siteTabId,
        active: true,
      });
      const flow: Pending = {
        requestId,
        state,
        nonce,
        adapterId: site.adapterId,
        siteOrigin: site.origin,
        siteTabId,
        createdAt: deps.now(),
      };
      await storage.set({ [flowKey(walletTab.id!)]: flow });
    } catch {
      await tell(siteTabId, site.origin, { t: 'PP_DENIED', text: FAILED });
    }
  }

  async function result(flow: Pending): Promise<Decision> {
    if (deps.now() - flow.createdAt > FLOW_MS) return deny(CANCELLED);
    const site = EXT_SITES.find((s) => s.adapterId === flow.adapterId);
    if (!site) return deny(FAILED);
    try {
      const { receipt } = await post(
        `/${flow.requestId}/result`,
        { nonce: flow.nonce },
        ExtResultResponse,
      );
      return await decide(receipt, site.claim, await deps.strict(), {
        jwks: { keys: [deps.receiptKey] },
        iss: platformOrigin,
        aud: flow.siteOrigin,
        requestId: flow.requestId,
        nonceHash: await secretHashHex(flow.nonce),
        now: Math.floor(deps.now() / 1000),
      });
    } catch {
      return deny(FAILED);
    }
  }

  return {
    async onMessage(
      message: unknown,
      sender: chrome.runtime.MessageSender,
    ): Promise<HelloAnswer | undefined> {
      const site = siteOf(sender);
      const parsed = ToWorker.safeParse(message);
      if (!site || !parsed.success) return undefined;
      const tab = sender.tab!;
      switch (parsed.data.t) {
        case 'PP_START':
          if (parsed.data.adapterId === site.adapterId) await start(site, tab);
          return undefined;
        case 'PP_NO_GATE':
          deps.setTitle(tab.id!, 'No supported age gate on this page');
          return undefined;
        case 'PP_HELLO': {
          const key = clearedKey(tab.id!);
          return { cleared: (await storage.get(key))[key] === site.origin };
        }
      }
    },

    /** The wallet reached its end page: only a signal to fetch the result. */
    async onWalletUrl(walletTabId: number, url: string): Promise<void> {
      let at: URL;
      try {
        at = new URL(url);
      } catch {
        return;
      }
      if (at.origin !== platformOrigin || at.pathname !== '/wallet/ext-done') return;
      const flow = await takeFlow(
        walletTabId,
        (f) =>
          at.searchParams.get('rid') === f.requestId && at.searchParams.get('state') === f.state,
      );
      if (!flow) return;
      await answer(flow, await result(flow));
      await tabs.update(flow.siteTabId, { active: true }).catch(() => undefined);
      await tabs.remove(walletTabId).catch(() => undefined);
    },

    async onTabRemoved(tabId: number): Promise<void> {
      await storage.remove(clearedKey(tabId));
      const flow = await takeFlow(tabId, () => true);
      if (flow) await answer(flow, deny(CANCELLED));
    },
  };
}
