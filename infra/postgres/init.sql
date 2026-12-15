-- Extensions Cumulo needs. Runs once, on an empty database volume.
-- citext        : case-insensitive email uniqueness
-- pg_trgm       : fuzzy and prefix file-name search
-- unaccent      : search without accents (Turkish "i" handling)
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;
