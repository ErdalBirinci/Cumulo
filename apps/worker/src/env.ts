import { existsSync } from "node:fs";
import { z } from "zod";

/**
 * Worker environment. The worker is started by hand (`npm run dev:worker`), so it loads `.env`
 * itself; values already set in the shell win, which is how a deploy passes secrets.
 */

if (existsSync(".env")) {
  process.loadEnvFile(".env");
}

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),

  TOKEN_ENCRYPTION_KEYS: z.string().min(1),
  TOKEN_ENCRYPTION_CURRENT_KEY_VERSION: z.coerce.number().int().min(1).default(1),

  GOOGLE_DRIVE_CLIENT_ID: z.string().optional(),
  GOOGLE_DRIVE_CLIENT_SECRET: z.string().optional(),
  DROPBOX_APP_KEY: z.string().optional(),
  DROPBOX_APP_SECRET: z.string().optional(),
  MICROSOFT_GRAPH_CLIENT_ID: z.string().optional(),
  MICROSOFT_GRAPH_CLIENT_SECRET: z.string().optional(),
  MICROSOFT_GRAPH_TENANT_ID: z.string().default("common"),

  SYNC_MAX_FILES: z.coerce.number().int().positive().default(5_000),
  SYNC_MAX_PAGES: z.coerce.number().int().positive().default(100),
  SYNC_MAX_DURATION_MS: z.coerce.number().int().positive().default(15_000),
  WORKER_CONCURRENCY_SYNC: z.coerce.number().int().positive().default(4),
  WORKER_CONCURRENCY_WEBHOOK: z.coerce.number().int().positive().default(4),
  /** One sync per account per window, however many notifications arrive. 0 turns it off. */
  WEBHOOK_DEBOUNCE_SECONDS: z.coerce.number().int().nonnegative().default(30),

  /** Cron pattern for the nightly sync sweep (UTC). Empty turns the sweep off. */
  SYNC_SCHEDULE: z.string().default("0 3 * * *"),
  /** How many accounts one sweep hands to the sync queue. */
  SYNC_SWEEP_BATCH: z.coerce.number().int().positive().default(25),
  /** An account synced more recently than this is skipped by the sweep. */
  SYNC_MIN_AGE_HOURS: z.coerce.number().int().positive().default(20),
  /** How often the worker writes its heartbeat to Redis. The key lives 120 seconds. */
  HEARTBEAT_INTERVAL_MS: z.coerce.number().int().positive().default(20_000),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
    .join("; ");
  throw new Error(`Invalid worker environment. ${issues}`);
}

export const workerEnv = parsed.data;
