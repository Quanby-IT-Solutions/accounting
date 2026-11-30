-- Additive only. Do not use these labels in the same transaction.
-- PostgreSQL cannot read a newly added enum value until this statement commits.
-- Existing rows, series, and enum labels are not read or changed.
-- Rollback is a no-op: enum values are not removed.
ALTER TYPE series_doc_type ADD VALUE IF NOT EXISTS 'void_adjustment';
ALTER TYPE series_doc_type ADD VALUE IF NOT EXISTS 'cancelled_sale';
ALTER TYPE series_doc_type ADD VALUE IF NOT EXISTS 'credit_memo';
ALTER TYPE series_doc_type ADD VALUE IF NOT EXISTS 'refund_adjustment';
ALTER TYPE series_doc_type ADD VALUE IF NOT EXISTS 'correction';
ALTER TYPE series_doc_type ADD VALUE IF NOT EXISTS 'debit_memo';
ALTER TYPE series_doc_type ADD VALUE IF NOT EXISTS 'offline_sync_adjustment';

ALTER TYPE adjustment_document_type ADD VALUE IF NOT EXISTS 'debit_memo';
ALTER TYPE adjustment_document_type ADD VALUE IF NOT EXISTS 'offline_sync';
