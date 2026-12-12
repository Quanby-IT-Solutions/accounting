-- Historical deployments retain their existing facts without a backfilled approval.
ALTER TABLE public.release_log
	ADD COLUMN IF NOT EXISTS material_review jsonb
	CONSTRAINT release_log_material_review_object CHECK (
		material_review IS NULL
		OR (classification = 'material' AND jsonb_typeof(material_review) = 'object')
	);
