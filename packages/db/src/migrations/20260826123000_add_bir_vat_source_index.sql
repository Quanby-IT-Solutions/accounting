-- Form 2550Q reads posted Sales Book and Purchases Book documents for a filing period.
-- Match the company, posting-state, book, and document-date predicates in that order.
CREATE INDEX IF NOT EXISTS looseleaf_source_documents_vat_report_idx
  ON looseleaf_source_documents (company_id, posting_status, journal_kind, document_date);
