import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The producer must degrade quietly: without Redis the caller gets `false` and runs the sync in
 * the web process. The env module is mocked so the test does not depend on the machine's shell.
 */

vi.mock("./env", () => ({ env: { REDIS_URL: undefined } }));

const { enqueueSyncRun, readSyncQueueCounts } = await import("./sync-queue");

beforeEach(() => {
  vi.clearAllMocks();
});

describe("sync queue producer", () => {
  it("returns false when Redis is not configured", async () => {
    const queued = await enqueueSyncRun({ userId: "user-1", accountId: "account-1", runId: "run-1" });
    expect(queued).toBe(false);
  });

  it("reports no queue depth when Redis is not configured", async () => {
    expect(await readSyncQueueCounts()).toBeNull();
  });
});
