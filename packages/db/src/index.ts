import { PrismaClient } from "@prisma/client";

/**
 * Prisma client singleton.
 *
 * Next.js reloads modules in development, which would otherwise open a new pool on every change.
 * In production a single client is created per process. Repositories in this package are the only
 * place allowed to query the database, and each user-owned query must filter by userId.
 */

const globalForPrisma = globalThis as unknown as { cumuloPrisma?: PrismaClient };

function createClient(): PrismaClient {
  return new PrismaClient({
    log:
      process.env.NODE_ENV === "development"
        ? [{ emit: "event", level: "query" }, { emit: "stdout", level: "warn" }, { emit: "stdout", level: "error" }]
        : [{ emit: "stdout", level: "warn" }, { emit: "stdout", level: "error" }],
  });
}

export const prisma: PrismaClient = globalForPrisma.cumuloPrisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.cumuloPrisma = prisma;
}

/** True when the database answers a trivial query. Used by the health endpoint and the UI banner. */
export async function isDatabaseReachable(): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

export * from "@prisma/client";
