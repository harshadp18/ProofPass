import assert from "node:assert/strict";
import { test } from "node:test";
import { startWorker } from "../apps/platform/src/lib/wallet/start-worker.ts";

class FakeWorker extends EventTarget {
  terminated = false;
  constructor(event: "message" | "error" | null) {
    super();
    if (event) setTimeout(() => this.dispatchEvent(new Event(event)), 1);
  }
  terminate() {
    this.terminated = true;
  }
}
function factory(...events: ("message" | "error" | null)[]) {
  const made: FakeWorker[] = [];
  return {
    made,
    create: () => {
      const worker = new FakeWorker(events[made.length]!);
      made.push(worker);
      return worker as unknown as Worker;
    },
  };
}

test("returns a worker after its first message", async () => {
  const f = factory("message");
  assert.equal(await startWorker(f.create, 50), f.made[0]);
  assert.equal(f.made[0]!.terminated, false);
});

test("tries a second time after a load error or silence", async () => {
  for (const first of ["error", null] as const) {
    const f = factory(first, "message");
    assert.equal(await startWorker(f.create, 20), f.made[1]);
    assert.equal(f.made[0]!.terminated, true);
  }
});

test("gives up after two failures and leaves no worker behind", async () => {
  const f = factory("error", null);
  await assert.rejects(startWorker(f.create, 20), /could not start/);
  assert.deepEqual(f.made.map((w) => w.terminated), [true, true]);
});
