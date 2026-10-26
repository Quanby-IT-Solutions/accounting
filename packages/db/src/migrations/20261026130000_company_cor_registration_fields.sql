-- Certificate facts are entered by the taxpayer; do not guess values for existing profiles.
ALTER TABLE companies
	ADD COLUMN IF NOT EXISTS tin_issuance_date date,
	ADD COLUMN IF NOT EXISTS registering_office text;
