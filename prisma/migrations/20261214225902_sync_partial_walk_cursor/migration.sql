-- AlterEnum
ALTER TYPE "SyncStatus" ADD VALUE 'PARTIAL';

-- AlterTable
ALTER TABLE "cloud_account" ADD COLUMN     "walk_cursor" JSONB;
