-- GAM schema reset migration
-- Keeps auth/user core tables and removes legacy procurement/asset tables
-- that are no longer used by the current GAM page implementation.

BEGIN;

DROP TABLE IF EXISTS
	ppmp,
	ppmp_projects,
	procurement_process,
	procurement_modes,
	funding_sources,
	budgets,
	user_budgets,
	ppmp_items,
	ppmp_schedules,
	approvals,
	approvers,
	entities,
	app,
	purchase_requests,
	vendor_info,
	contracts,
	inspection_acceptance,
	payments,
	audit_trail,
	notifications,
	documents,
	conference_events,
	invitations,
	payment_terms,
	categories,
	assets,
	asset_acquisitions,
	asset_acquisition_items,
	repair_history,
	asset_issuances,
	asset_issuance_items,
	asset_transfers,
	asset_returns,
	asset_return_items,
	asset_pullouts,
	asset_disposals,
	asset_disposal_items,
	depreciation_records,
	transfers,
	items,
	warehouses,
	locations,
	property_types,
	persons,
	document_categories,
	request_items,
	request_item_details,
	delivery_receipts,
	inventory_locations,
	inventory,
	delivery_receipt_items,
	supplier_details,
	ics,
	iar,
	rpci,
	rpcppe,
	rpcppe_items,
	iirup,
	iirup_items,
	ptr,
	ptr_items,
	par,
	par_items,
	rlsddp,
	rlsddp_items,
	obligation_requests,
	stock_requests,
	stocks,
	stock_details,
	delivered_stock,
	quotation_requests,
	supplier_items,
	receiving,
	completion_certificates,
	product_types,
	purchase_orders,
	purchase_order_items
CASCADE;

CREATE TABLE IF NOT EXISTS gam_page_collections (
	module_key text NOT NULL,
	collection_key text NOT NULL,
	payload jsonb NOT NULL DEFAULT '[]'::jsonb,
	updated_by text,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now(),
	CONSTRAINT gam_page_collections_pk PRIMARY KEY (module_key, collection_key),
	CONSTRAINT gam_page_collections_updated_by_fk FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS gam_page_collections_module_idx ON gam_page_collections (module_key);
CREATE INDEX IF NOT EXISTS gam_page_collections_updated_idx ON gam_page_collections (updated_at);

CREATE TABLE IF NOT EXISTS gam_activity_logs (
	id serial PRIMARY KEY,
	module_key text NOT NULL,
	collection_key text NOT NULL,
	action text NOT NULL,
	description text,
	actor_id text,
	metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
	created_at timestamp NOT NULL DEFAULT now(),
	CONSTRAINT gam_activity_logs_actor_fk FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS gam_activity_logs_module_idx ON gam_activity_logs (module_key, collection_key);
CREATE INDEX IF NOT EXISTS gam_activity_logs_created_idx ON gam_activity_logs (created_at);

CREATE TABLE IF NOT EXISTS gam_field_registry (
	id serial PRIMARY KEY,
	module_key text NOT NULL,
	section_key text NOT NULL,
	field_key text NOT NULL,
	label text NOT NULL,
	data_type text NOT NULL,
	required boolean NOT NULL DEFAULT false,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS gam_field_registry_module_idx ON gam_field_registry (module_key, section_key);
CREATE INDEX IF NOT EXISTS gam_field_registry_field_idx ON gam_field_registry (field_key);

COMMIT;
