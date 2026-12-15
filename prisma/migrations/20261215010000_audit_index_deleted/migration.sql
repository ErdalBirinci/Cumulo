-- Deleting the local index is a user action worth an audit entry.
ALTER TYPE "AuditAction" ADD VALUE 'INDEX_DELETED';
