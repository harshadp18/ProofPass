/** What this module needs of a `Worker`; a test passes its own. */
export type Startable = Pick<Worker, "addEventListener" | "removeEventListener" | "terminate">;

const START_MS = 15_000;

/**
 * Starts a worker and waits for its first message, which says that its code is loaded. A worker that
 * cannot be loaded, for example without a connection, stays silent: without this the page would wait
 * forever. It is tried twice.
 */
export async function startWorker<T extends Startable>(
  create: () => T,
  timeout = START_MS,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const worker = create();
    const started = await new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => done(false), timeout);
      const ready = () => done(true);
      const failed = () => done(false);
      function done(ok: boolean) {
        clearTimeout(timer);
        worker.removeEventListener("message", ready);
        worker.removeEventListener("error", failed);
        resolve(ok);
      }
      worker.addEventListener("message", ready);
      worker.addEventListener("error", failed);
    });
    if (started) return worker;
    worker.terminate();
    if (attempt === 2) throw new Error("The worker could not start");
  }
}
