-- Independent quarterly reviews preserve existing monthly source snapshots.
CREATE TABLE IF NOT EXISTS final_withholding_quarter_reviews (
 id serial PRIMARY KEY,
 company_id text NOT NULL REFERENCES companies(id),
 event_id integer NOT NULL REFERENCES final_withholding_events(id),
 destination text NOT NULL CHECK (destination IN ('1601-FQ','1602Q','1603Q')),
 evidence jsonb NOT NULL,
 reviewed_by_id text NOT NULL REFERENCES users(id),
 created_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS fwt_quarter_review_event_idx ON final_withholding_quarter_reviews(event_id);
CREATE INDEX IF NOT EXISTS fwt_quarter_review_company_idx ON final_withholding_quarter_reviews(company_id);
CREATE UNIQUE INDEX IF NOT EXISTS bir_1601fq_generation_identity_idx ON bir_form_records
 (company_id, (form_data->>'year'), (form_data->>'quarter'), (COALESCE(form_data->>'originalFormId','0')))
 WHERE form_type = '1601-FQ' AND form_data->>'fqVersion' = '1' AND status <> 'voided';
