"use client";

import QRCode from "qrcode";
import { useEffect, useRef, useState } from "react";
import { ERROR_MESSAGES } from "@proofpass/core/api/errors";
import { bookingFor, UNAVAILABLE, type Booking } from "@/lib/booking";
import type { CheckResult } from "@/lib/proofpass";

interface CheckPayload {
  requestId: string;
  walletUrl: string;
  expiresAt: string;
}

type BookingState = { kind: "IDLE" } | { kind: "WAITING"; data: CheckPayload } | Booking;

const POLL_MS = 1500;
const EXPIRED: Booking = { kind: "ERROR", message: ERROR_MESSAGES.REQUEST_EXPIRED };

/** `initial` is the signed result of a check that came back from the wallet. */
export function DemoCinema({ initial }: { initial: Booking | null }) {
  const [state, setState] = useState<BookingState>(initial ?? { kind: "IDLE" });
  const [starting, setStarting] = useState(false);
  const [remaining, setRemaining] = useState(300);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // The result is shown once: a reload starts again.
  useEffect(() => window.history.replaceState(null, "", "/"), []);

  // Coming back with the browser's Back button must not leave the button disabled.
  useEffect(() => {
    const reset = () => setStarting(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  // The phone path: ask for the answer until there is one.
  const requestId = state.kind === "WAITING" ? state.data.requestId : null;
  useEffect(() => {
    if (!requestId) return;
    let active = true;
    const poll = async () => {
      const res = await fetch(`/api/age-check/${encodeURIComponent(requestId)}`).catch(() => null);
      if (!active || !res?.ok) return;
      const booking = bookingFor((await res.json()) as CheckResult);
      if (active && booking) setState(booking);
    };
    const timer = window.setInterval(() => void poll(), POLL_MS);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [requestId]);

  // Render crisp 240px QR on plain white canvas
  useEffect(() => {
    if (state.kind !== "WAITING" || !canvasRef.current) return;
    void QRCode.toCanvas(canvasRef.current, state.data.walletUrl, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#18181b", light: "#ffffff" },
    });
  }, [state]);

  // Live countdown in waiting state
  useEffect(() => {
    if (state.kind !== "WAITING") return;
    const target = Date.parse(state.data.expiresAt);
    const tick = () => {
      setRemaining(Math.max(0, Math.ceil((target - Date.now()) / 1000)));
      if (Date.now() > target) setState(EXPIRED);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [state]);

  async function startVerification(mode: "redirect" | "qr") {
    setStarting(true);
    try {
      const res = await fetch("/api/age-check", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      const body = (await res.json()) as CheckPayload & { error?: string };
      if (!res.ok) {
        setState({ kind: "ERROR", message: body.error ?? UNAVAILABLE });
      } else if (mode === "redirect") {
        // The button stays disabled while the browser leaves the page.
        window.location.assign(body.walletUrl);
        return;
      } else {
        setState({ kind: "WAITING", data: body });
      }
    } catch {
      setState({ kind: "ERROR", message: UNAVAILABLE });
    }
    setStarting(false);
  }

  const mm = String(Math.floor(remaining / 60)).padStart(2, "0");
  const ss = String(remaining % 60).padStart(2, "0");

  return (
    <div className="min-h-dvh bg-white text-zinc-900">
      {/* Deliberately plain third-party cinema header (NOT ProofPass styling) */}
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span aria-hidden="true" className="inline-block h-3.5 w-3.5 rounded-sm bg-[#b3261e]" />
            <span className="text-[18px] font-bold tracking-tight text-zinc-900">Demo Cinema</span>
          </div>
          <span className="text-[12px] font-medium text-zinc-500">
            Independent Third-Party Site
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-200 pb-6">
          <div>
            <span className="inline-block rounded bg-[#b3261e] px-2 py-0.5 text-[12px] font-bold text-white">
              A (18+)
            </span>
            <h1 className="mt-2 text-[32px] font-bold tracking-tight text-zinc-900">
              Midnight Signal
            </h1>
            <p className="mt-1 text-[15px] text-zinc-600">
              Tonight · 21:30 · Screen 4 · Adults only (18+). No birthdate is shared with Demo
              Cinema.
            </p>
          </div>
          <div className="text-left sm:text-right text-[14px] text-zinc-600">
            <p className="font-semibold text-zinc-900">₹380 / seat</p>
            <p>Online ticket booking</p>
          </div>
        </div>

        <section className="mt-8">
          {state.kind === "IDLE" && (
            <div className="rounded-lg border border-zinc-200 p-6 sm:p-8">
              <h2 className="text-[20px] font-semibold text-zinc-900">
                Confirm your age to unlock seats
              </h2>
              <p className="mt-1.5 max-w-lg text-[14.5px] text-zinc-600">
                Demo Cinema asks ProofPass for one yes/no fact — whether you are 18 or older. We
                never see your name, college, employer, or date of birth.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={starting}
                  onClick={() => void startVerification("redirect")}
                  className="inline-flex min-h-[48px] cursor-pointer items-center justify-center rounded-md bg-[#b3261e] px-6 text-[15px] font-semibold text-white hover:bg-[#991f18] disabled:opacity-60"
                >
                  {starting ? "Starting check…" : "Verify age with ProofPass"}
                </button>
                <button
                  type="button"
                  disabled={starting}
                  onClick={() => void startVerification("qr")}
                  className="inline-flex min-h-[48px] cursor-pointer items-center rounded-md px-4 text-[13.5px] font-medium text-zinc-600 hover:text-zinc-900 disabled:opacity-60"
                >
                  Use my phone instead
                </button>
              </div>
            </div>
          )}

          {state.kind === "WAITING" && (
            <div className="grid grid-cols-1 gap-8 rounded-lg border border-zinc-200 p-6 md:grid-cols-[1fr_auto]">
              <div className="flex flex-col gap-4">
                <div>
                  <h2 className="text-[20px] font-semibold text-zinc-900">
                    Scan to prove you are 18+
                  </h2>
                  <p className="mt-1 text-[14px] text-zinc-600">
                    Open ProofPass on your phone and scan the QR code, or open directly on this
                    device.
                  </p>
                </div>

                {/* Shown above QR on phones via order-first md:order-none */}
                <a
                  href={state.data.walletUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="order-first inline-flex min-h-[44px] w-fit items-center justify-center rounded-md bg-[#b3261e] px-5 text-[14px] font-semibold text-white hover:bg-[#991f18] md:order-none"
                >
                  Open ProofPass on this device
                </a>

                <p className="text-[14px] text-zinc-600">
                  Time remaining:{" "}
                  <span className="font-mono font-semibold text-zinc-900 tabular-nums">
                    {mm}:{ss}
                  </span>
                </p>

                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setState({ kind: "IDLE" })}
                    className="inline-flex min-h-[44px] cursor-pointer items-center rounded-md px-4 text-[13.5px] font-medium text-zinc-600 hover:text-zinc-900"
                  >
                    Cancel
                  </button>
                </div>
              </div>

              <div className="flex flex-col items-center justify-center rounded-md border border-zinc-200 bg-white p-3">
                <canvas
                  ref={canvasRef}
                  width={240}
                  height={240}
                  role="img"
                  aria-label={`QR code for age verification ${state.data.requestId}`}
                  className="block"
                />
              </div>
            </div>
          )}

          {state.kind === "UNLOCKED" && (
            <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-6 sm:p-8">
              <h2 className="text-[22px] font-bold text-emerald-900">
                Age verified. Booking unlocked.
              </h2>
              <p className="mt-1.5 text-[14.5px] text-emerald-800">
                Demo Cinema received only: Over 18 — Yes. Your name, birth date and documents were
                not shared.
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => setState({ kind: "IDLE" })}
                  className="inline-flex min-h-[44px] cursor-pointer items-center rounded-md bg-emerald-800 px-5 text-[14px] font-semibold text-white"
                >
                  Select seats (demo)
                </button>
              </div>
            </div>
          )}

          {state.kind === "UNDER_18" && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-6 sm:p-8">
              <h2 className="text-[22px] font-bold text-amber-900">
                You must be 18 or older to book this film.
              </h2>
              <p className="mt-1.5 text-[14.5px] text-amber-800">
                Demo Cinema received only: Over 18 — No. Your name, birth date and documents were
                not shared.
              </p>
              <button
                type="button"
                onClick={() => setState({ kind: "IDLE" })}
                className="mt-5 inline-flex min-h-[44px] cursor-pointer items-center rounded-md border border-amber-400 bg-white px-5 text-[14px] font-semibold text-amber-900"
              >
                Try again
              </button>
            </div>
          )}

          {state.kind === "ERROR" && (
            <div className="rounded-lg border border-red-300 bg-red-50 p-6 sm:p-8">
              <h2 className="text-[20px] font-bold text-red-900">Could not verify age</h2>
              <p className="mt-1.5 text-[14.5px] text-red-800">{state.message}</p>
              <button
                type="button"
                onClick={() => setState({ kind: "IDLE" })}
                className="mt-5 inline-flex min-h-[44px] cursor-pointer items-center rounded-md bg-[#b3261e] px-5 text-[14px] font-semibold text-white"
              >
                Try again
              </button>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
