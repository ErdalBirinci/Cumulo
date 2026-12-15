/**
 * The sync job contract, shared by the web app (producer) and the worker (consumer).
 * The payload carries ids only: no tokens, no file contents. The run row holds all state, so a
 * retried job continues from the saved cursor.
 */

export const SYNC_QUEUE_NAME = "sync";

export interface SyncJob {
  userId: string;
  accountId: string;
  /** SyncRun id created by startSyncRun before the job was added. */
  runId: string;
}
