-- INV-1 device test seed. Run ONLY against the sandbox's own harness
-- database (container qe-e2e-<8 hex>), never a configured database:
--
--   docker exec -i <qe-e2e-container> psql -U postgres -d invoicing \
--     < apps/mobile/integration_test/support/register_seed.sql
--
-- Five invoices tagged INV1DEV: one of each source in branch staff's
-- branch, and an electronic one in another branch of the same company.
-- Idempotent: rows already there are left alone.
WITH staff AS (
  SELECT company_id, branch_id FROM users
  WHERE email = 'branch-1@north.demo.quanby.example'
), other AS (
  SELECT b.id FROM branches b, staff s
  WHERE b.company_id = s.company_id AND b.id <> s.branch_id
  ORDER BY b.id LIMIT 1
), rows (key, branch, invoice_no, status, day, origin, buyer, net, balance) AS (
  SELECT 'E', s.branch_id, '0000770001', 'posted', '2026-11-15 10:00', 'system_issued', NULL, '1000.50', '200.25' FROM staff s
  UNION ALL SELECT 'D', s.branch_id, NULL, 'draft', '2026-11-20 09:00', 'system_issued', NULL, '0.00', '0.00' FROM staff s
  UNION ALL SELECT 'H', s.branch_id, '0000770003', 'posted', '2025-01-10 00:00', 'historical', 'INV1DEV Old Buyer', '500.00', '0.00' FROM staff s
  UNION ALL SELECT 'M', s.branch_id, '0000770004', 'posted', '2026-11-18 08:00', 'system_issued', NULL, '75.00', '0.00' FROM staff s
  UNION ALL SELECT 'O', o.id, '0000770005', 'posted', '2026-11-16 12:00', 'system_issued', NULL, '10.00', '0.00' FROM other o
)
INSERT INTO sales_invoice (company_id, branch_id, receipt_no, invoice_no, transaction_no, status,
  transaction_date, record_origin, source_customer_name, net_amount, balance_due)
SELECT s.company_id, r.branch, 'R-INV1DEV-' || r.key, r.invoice_no, 'T-INV1DEV-' || r.key,
  r.status::transaction_status, r.day::timestamp, r.origin, r.buyer, r.net::numeric, r.balance::numeric
FROM rows r, staff s
WHERE NOT EXISTS (
  SELECT 1 FROM sales_invoice x WHERE x.transaction_no = 'T-INV1DEV-' || r.key
);

UPDATE sales_invoice SET manual_serial = 'MS-INV1DEV'
WHERE transaction_no = 'T-INV1DEV-M';
