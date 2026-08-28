# Complete e-journal TXT layout — draft v1

`EJOURNAL-TXT-1.0-DRAFT` is a UTF-8, pipe-delimited evidence layout. It is a draft for accountant and BIR reviewer confirmation; it is not represented as an official BIR-prescribed file format.

The file has four parts: `EJOURNAL` software/layout header, `TAXPAYER` identity, `SCOPE` filters, and one `COLUMNS` row followed by transaction rows. The trailer contains `SOURCE_ROWS`, `JOURNAL_LINES`, and the SHA-256 checksum calculated over the pre-trailer content plus its final CRLF.

Transaction columns are: `RECORD_TYPE`, `SOURCE_DOCUMENT_NO`, `ORIGINAL_DOCUMENT_NO`, `JOURNAL_REFERENCE`, `TRANSACTION_AT`, `TAX_TREATMENT`, `TAXABLE_AMOUNT`, `VAT_AMOUNT`, `DISCOUNT_AMOUNT`, `DEBIT`, `CREDIT`, `STATUS`, and `DESCRIPTION`.

Pipes and line breaks in field values are normalized to spaces. The export stores an immutable manifest and audit event, but does not store the raw TXT content in the database.
