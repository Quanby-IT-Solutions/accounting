-- Zero-tax sales classifications do not post output VAT. Preserve existing mappings.
ALTER TABLE tax_configurations ALTER COLUMN output_vat_account_id DROP NOT NULL;
