/** Messages between the content script and the worker (SPEC §9.29.4). */
import { z } from 'zod';

/** Content script → worker. The origin is never in the message: the browser reports it. */
export const ToWorker = z.discriminatedUnion('t', [
  /** The user clicked "Verify with ProofPass". */
  z.object({ t: z.literal('PP_START'), adapterId: z.string().max(40) }).strict(),
  /** A page of the site was opened; the answer says whether this tab was cleared before. */
  z.object({ t: z.literal('PP_HELLO') }).strict(),
  z.object({ t: z.literal('PP_NO_GATE') }).strict(),
]);
export type ToWorker = z.infer<typeof ToWorker>;

/** Worker → content script. Only PP_CLEAR ever opens a gate. */
export const ToContent = z.discriminatedUnion('t', [
  z.object({ t: z.literal('PP_CLEAR') }).strict(),
  z.object({ t: z.literal('PP_DENIED'), text: z.string().max(200) }).strict(),
]);
export type ToContent = z.infer<typeof ToContent>;

export const HelloAnswer = z.object({ cleared: z.boolean() }).strict();
export type HelloAnswer = z.infer<typeof HelloAnswer>;

/** A flow that takes longer is over (§9.29.4 step 8). */
export const FLOW_MS = 5 * 60_000;
export const CANCELLED = 'Verification cancelled';
