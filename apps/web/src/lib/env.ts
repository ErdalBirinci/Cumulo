import { z } from "zod";

/**
 * Server environment, validated once at module load.
 *
 * Optional values stay optional so the app boots for a developer who has only Postgres running.
 * Values that are required in production are enforced here, and a missing secret fails the boot
 * instead of silently weakening security.
 */

const developmentAuthSecret = "cumulo-development-only-secret-change-me-32";

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  APP_URL: z.string().url().default("http://localhost:3000"),

  DATABASE_URL: z
    .string()
    .min(1)
    .default("postgresql://cumulo:cumulo@localhost:5432/cumulo?schema=public"),
  REDIS_URL: z.string().min(1).optional(),

  BETTER_AUTH_SECRET: z.string().min(32).optional(),
  BETTER_AUTH_URL: z.string().url().optional(),
  BETTER_AUTH_TRUSTED_ORIGINS: z.string().optional(),

  GOOGLE_OAUTH_CLIENT_ID: z.string().optional(),
  GOOGLE_OAUTH_CLIENT_SECRET: z.string().optional(),
  MICROSOFT_OAUTH_CLIENT_ID: z.string().optional(),
  MICROSOFT_OAUTH_CLIENT_SECRET: z.string().optional(),
  MICROSOFT_OAUTH_TENANT_ID: z.string().default("common"),

  GOOGLE_DRIVE_CLIENT_ID: z.string().optional(),
  GOOGLE_DRIVE_CLIENT_SECRET: z.string().optional(),
  DROPBOX_APP_KEY: z.string().optional(),
  DROPBOX_APP_SECRET: z.string().optional(),
  MICROSOFT_GRAPH_CLIENT_ID: z.string().optional(),
  MICROSOFT_GRAPH_CLIENT_SECRET: z.string().optional(),
  MICROSOFT_GRAPH_TENANT_ID: z.string().default("common"),

  // Webhook secrets. Both stay optional: without them the webhook routes answer 503.
  DROPBOX_WEBHOOK_APP_SECRET: z.string().optional(),
  MICROSOFT_GRAPH_WEBHOOK_CLIENT_STATE: z.string().optional(),

  TOKEN_ENCRYPTION_KEYS: z.string().optional(),
  TOKEN_ENCRYPTION_CURRENT_KEY_VERSION: z.coerce.number().int().min(1).default(1),

  SMTP_URL: z.string().optional(),
  EMAIL_FROM: z.string().default("Cumulo <hello@cumulo.app>"),

  MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(5 * 1024 ** 3),
  // Run budget for one metadata sync run: files handled, provider pages of up to 1000 items, and a
  // time limit in milliseconds. A run that hits any limit pauses and keeps a cursor, so the next
  // run continues where it stopped. The defaults keep one background run short.
  SYNC_MAX_FILES: z.coerce.number().int().positive().default(5_000),
  SYNC_MAX_PAGES: z.coerce.number().int().positive().default(100),
  SYNC_MAX_DURATION_MS: z.coerce.number().int().positive().default(15_000),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  SENTRY_DSN: z.string().optional(),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
    .join("; ");
  throw new Error(`Invalid environment configuration. ${issues}`);
}

const raw = parsed.data;
const isProduction = raw.NODE_ENV === "production";
// `next build` runs module code with NODE_ENV=production. A build must not need real secrets, a
// running server must. Runtime enforcement happens below via assertRuntimeSecrets().
const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";

if (isProduction && !isBuildPhase && !raw.BETTER_AUTH_SECRET) {
  throw new Error("BETTER_AUTH_SECRET is required in production (32+ characters).");
}

export const env = {
  ...raw,
  BETTER_AUTH_SECRET: raw.BETTER_AUTH_SECRET ?? developmentAuthSecret,
  BETTER_AUTH_URL: raw.BETTER_AUTH_URL ?? raw.APP_URL,
  isProduction,
  isDevelopment: raw.NODE_ENV === "development",
} as const;

/** Which sign-in providers have credentials. The UI only shows buttons that can work. */
export const signInProviders = {
  google: Boolean(env.GOOGLE_OAUTH_CLIENT_ID && env.GOOGLE_OAUTH_CLIENT_SECRET),
  microsoft: Boolean(env.MICROSOFT_OAUTH_CLIENT_ID && env.MICROSOFT_OAUTH_CLIENT_SECRET),
} as const;

/** Which storage providers can be connected. Phase 2 wires Google Drive to the connect flow. */
export const storageProviderCredentials = {
  googleDrive: Boolean(env.GOOGLE_DRIVE_CLIENT_ID && env.GOOGLE_DRIVE_CLIENT_SECRET),
  dropbox: Boolean(env.DROPBOX_APP_KEY && env.DROPBOX_APP_SECRET),
  onedrive: Boolean(env.MICROSOFT_GRAPH_CLIENT_ID && env.MICROSOFT_GRAPH_CLIENT_SECRET),
} as const;

export const trustedOrigins = (env.BETTER_AUTH_TRUSTED_ORIGINS ?? env.APP_URL)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
