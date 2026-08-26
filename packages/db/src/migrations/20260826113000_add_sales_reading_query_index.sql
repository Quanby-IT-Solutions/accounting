-- X and Z readings filter finalized sales by terminal and business-day window.
-- Keep this ordered to support the equality terminal filter followed by the
-- transaction-date range; status is then available to complete the report filter.
CREATE INDEX IF NOT EXISTS sales_terminal_date_status_idx
  ON sales_invoices (terminal_id, transaction_date, status);
