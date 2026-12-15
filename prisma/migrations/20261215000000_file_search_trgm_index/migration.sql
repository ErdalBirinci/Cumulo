-- Search finds a substring in the file name or in the path: Prisma emits ILIKE '%term%' for
-- `contains` with mode "insensitive". A B-tree index cannot serve that pattern; a trigram GIN
-- index can. pg_trgm is a trusted extension since Postgres 13, so the app role can create it.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- These two indexes are outside the Prisma schema on purpose: Prisma cannot express GIN with
-- trigram operator classes. Keep them in sync with `searchFiles` in apps/web/src/features/files.
CREATE INDEX "file_name_trgm_idx" ON "file" USING GIN ("name" gin_trgm_ops);
CREATE INDEX "file_path_trgm_idx" ON "file" USING GIN ("path" gin_trgm_ops);
