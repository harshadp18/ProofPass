"use client";

/**
 * A page reload does not lock the wallet (DV-81). At the unlock this tab gets a random secret, which
 * stays in its sessionStorage. IndexedDB holds the wallet key, encrypted with that secret. One half
 * without the other opens nothing. The passphrase and the auth key are in neither.
 */
import { randomB64u } from "@proofpass/core/encoding";
import { RELOAD_SESSION_KEY } from "@/lib/store-constants";

export interface TabSecret {
  tab: string;
  secret: string;
}

/** A browser copies sessionStorage into a duplicated tab. The first tab holds the lock of its id. */
let held: string | null = null;
const hold = (tab: string): Promise<boolean> =>
  new Promise((resolve) => {
    // After a reload the page before may need a moment to let go.
    navigator.locks
      .request(`proofpass-tab-${tab}`, { signal: AbortSignal.timeout(1_000) }, () => {
        held = tab;
        resolve(true);
        return new Promise<never>(() => undefined);
      })
      .catch(() => resolve(false));
  });

/** The half of this tab, or null: it is new, it was locked, or it is a copy of another tab. */
export async function readTabSecret(): Promise<TabSecret | null> {
  try {
    const [tab, secret] = (window.sessionStorage.getItem(RELOAD_SESSION_KEY) ?? "").split(".");
    if (!tab || !secret) return null;
    if (tab === held || (await hold(tab))) return { tab, secret };
  } catch {
    // The browser blocks the storage: the wallet starts locked.
  }
  forgetTabSecret();
  return null;
}
/** Null when the browser blocks the storage: then a reload locks the wallet. */
export function newTabSecret(): TabSecret | null {
  const pair = { tab: held ?? randomB64u(16), secret: randomB64u(32) };
  try {
    window.sessionStorage.setItem(RELOAD_SESSION_KEY, `${pair.tab}.${pair.secret}`);
  } catch {
    return null;
  }
  if (!held) void hold(pair.tab);
  return pair;
}
export function forgetTabSecret(): void {
  try {
    window.sessionStorage.removeItem(RELOAD_SESSION_KEY);
  } catch {
    // Nothing was stored.
  }
}
