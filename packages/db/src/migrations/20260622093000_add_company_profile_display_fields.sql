ALTER TABLE companies
	ADD COLUMN IF NOT EXISTS logo_url text,
	ADD COLUMN IF NOT EXISTS logo_alt text,
	ADD COLUMN IF NOT EXISTS profile_accent_color text NOT NULL DEFAULT '#0b5fff';

UPDATE companies
SET
	logo_url = COALESCE(logo_url, '/quanby.png'),
	logo_alt = COALESCE(logo_alt, COALESCE(NULLIF(trade_name, ''), legal_name) || ' logo'),
	profile_accent_color = COALESCE(NULLIF(profile_accent_color, ''), '#0b5fff'),
	updated_at = NOW()
WHERE logo_url IS NULL
	OR logo_alt IS NULL
	OR profile_accent_color IS NULL
	OR profile_accent_color = '';
