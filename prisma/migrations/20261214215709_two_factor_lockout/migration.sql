-- DropIndex
DROP INDEX "file_name_trgm_idx";

-- DropIndex
DROP INDEX "file_search_vector_idx";

-- AlterTable
ALTER TABLE "file" ALTER COLUMN "search_vector" DROP DEFAULT;

-- AlterTable
ALTER TABLE "two_factor" ADD COLUMN     "failed_verification_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "locked_until" TIMESTAMP(3);
