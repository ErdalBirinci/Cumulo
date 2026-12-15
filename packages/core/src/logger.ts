import pino, { type Logger } from "pino";

/**
 * One logger for web and worker. Tokens, cookies and authorization headers are redacted at the
 * logger level, so an accidental log call cannot leak a credential.
 */

const REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  "res.headers['set-cookie']",
  "accessToken",
  "refreshToken",
  "access_token",
  "refresh_token",
  "id_token",
  "password",
  "code",
  "state",
  "codeVerifier",
  "*.accessToken",
  "*.refreshToken",
  "*.password",
  "*.token",
];

const level = process.env.LOG_LEVEL ?? "info";

export const logger: Logger = pino({
  level,
  redact: { paths: REDACT_PATHS, censor: "[redacted]" },
  base: { service: process.env.CUMULO_SERVICE ?? "cumulo" },
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: {
    level: (label) => ({ level: label }),
  },
});

export type LogContext = Record<string, string | number | boolean | null | undefined>;
