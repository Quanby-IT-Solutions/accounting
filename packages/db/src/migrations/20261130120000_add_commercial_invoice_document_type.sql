-- Additive only. Do not wrap this statement in a transaction.
-- PostgreSQL before 12 rejects ALTER TYPE ... ADD VALUE inside a transaction,
-- and a newly added value cannot be used until this statement commits.
-- Existing rows, series, and enum labels are not read or changed.
-- Rollback is a no-op: enum values are not removed.
ALTER TYPE series_doc_type ADD VALUE IF NOT EXISTS 'commercial_invoice';
