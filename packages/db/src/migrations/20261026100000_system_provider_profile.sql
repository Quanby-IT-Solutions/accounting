-- Additive provider-owned configuration. Existing company and business rows are untouched.
CREATE TABLE IF NOT EXISTS public.system_provider_profile (
    id text PRIMARY KEY DEFAULT 'quanby',
    software_name text NOT NULL,
    software_version text NOT NULL,
    pos_supplier_name text NOT NULL,
    pos_supplier_tin text NOT NULL,
    pos_supplier_address text NOT NULL,
    pos_supplier_accreditation_no text NOT NULL,
    pos_supplier_accreditation_issued_at date NOT NULL,
    pos_supplier_accreditation_valid_until date NOT NULL,
    compliance_notes text NOT NULL DEFAULT '',
    is_placeholder boolean NOT NULL DEFAULT true,
    created_at timestamp NOT NULL DEFAULT now(),
    updated_at timestamp NOT NULL DEFAULT now(),
    CONSTRAINT system_provider_profile_singleton CHECK (id = 'quanby'),
    CONSTRAINT system_provider_profile_date_order CHECK (
        pos_supplier_accreditation_valid_until >= pos_supplier_accreditation_issued_at
    )
);

-- The backend/database owner manages this row. Browser roles receive no write policy.
ALTER TABLE public.system_provider_profile ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.system_provider_profile IS
    'System-managed software and POS supplier identity. Initial values are dummy data; replace with approved provider details and set is_placeholder=false.';

INSERT INTO public.system_provider_profile (
    id, software_name, software_version, pos_supplier_name, pos_supplier_tin,
    pos_supplier_address, pos_supplier_accreditation_no,
    pos_supplier_accreditation_issued_at, pos_supplier_accreditation_valid_until,
    compliance_notes, is_placeholder
) VALUES (
    'quanby', 'QAcctg POS + Accounting', '1.0.0', 'Quanby IT Solutions, Inc.',
    '000-000-000-000', 'DUMMY supplier address - replace with the official registered address',
    'DUMMY-ACCREDITATION-REPLACE-ME', DATE '2026-01-01', DATE '2031-01-01',
    'DUMMY PROVIDER DATA: replace supplier identity, accreditation number and dates with approved details before production use.',
    true
)
ON CONFLICT (id) DO NOTHING;
