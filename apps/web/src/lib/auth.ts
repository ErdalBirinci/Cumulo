import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { twoFactor } from "better-auth/plugins";
import { prisma } from "@cumulo/db";
import { env, signInProviders, trustedOrigins } from "./env";

/**
 * Better Auth configuration.
 *
 * Model names map to the Prisma client properties in prisma/schema.prisma. Session cookies are
 * HttpOnly, Secure in production and SameSite=Lax (Better Auth defaults). OAuth tokens that come
 * from a sign-in are encrypted by the adapter; tokens for file providers never touch this table.
 */
export const auth = betterAuth({
  appName: "Cumulo",
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,

  database: prismaAdapter(prisma, { provider: "postgresql" }),

  user: {
    modelName: "user",
  },
  session: {
    modelName: "session",
    expiresIn: 60 * 60 * 24 * 30, // 30 days
    updateAge: 60 * 60 * 24, // extend at most once a day
    // No cookie cache: every page reads the session from Postgres. A cached session would keep a
    // revoked session and a stale twoFactorEnabled value alive for minutes, and the app shell
    // already queries the database on each request.
  },
  account: {
    modelName: "authAccount",
    encryptOAuthTokens: true,
  },
  verification: {
    modelName: "verification",
  },

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    autoSignIn: true,
    requireEmailVerification: false, // no mailer configured in Phase 1
  },

  socialProviders: {
    ...(signInProviders.google
      ? {
          google: {
            clientId: env.GOOGLE_OAUTH_CLIENT_ID as string,
            clientSecret: env.GOOGLE_OAUTH_CLIENT_SECRET as string,
          },
        }
      : {}),
    ...(signInProviders.microsoft
      ? {
          microsoft: {
            clientId: env.MICROSOFT_OAUTH_CLIENT_ID as string,
            clientSecret: env.MICROSOFT_OAUTH_CLIENT_SECRET as string,
            tenantId: env.MICROSOFT_OAUTH_TENANT_ID,
          },
        }
      : {}),
  },

  plugins: [twoFactor({ issuer: "Cumulo" })],

  trustedOrigins,

  rateLimit: {
    enabled: true,
    window: 60,
    max: 60,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60, max: 5 },
      "/two-factor/verify-totp": { window: 60, max: 10 },
    },
  },

  advanced: {
    useSecureCookies: env.isProduction,
    ipAddress: {
      // Behind a reverse proxy, read the first forwarded address only.
      ipAddressHeaders: ["x-forwarded-for"],
    },
    database: {
      // Better Auth's default ids are short random strings. Every id column in prisma/schema.prisma
      // is a UUID, so the generator must match: uuid v4 for users, sessions, accounts and tokens.
      generateId: () => crypto.randomUUID(),
    },
  },
});

export type AuthSession = typeof auth.$Infer.Session;
