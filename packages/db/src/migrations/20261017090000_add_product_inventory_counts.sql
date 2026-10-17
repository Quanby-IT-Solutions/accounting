-- Physical counts are company-wide totals per product/date, not per-location lots.
-- Cost and inventory-account details are frozen so later catalog edits do not
-- silently change a previously recorded valuation.
CREATE TABLE IF NOT EXISTS product_inventory_counts (
	id serial PRIMARY KEY,
	company_id text NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
	product_service_id integer NOT NULL REFERENCES products_services(id) ON DELETE RESTRICT,
	counted_on date NOT NULL,
	quantity numeric(18,4) NOT NULL,
	unit_cost numeric(16,2) NOT NULL,
	unit text NOT NULL,
	inventory_account_id integer REFERENCES chart_of_accounts(id) ON DELETE SET NULL,
	inventory_account_code text,
	inventory_account_name text,
	location text NOT NULL DEFAULT '',
	notes text NOT NULL DEFAULT '',
	created_by_id text REFERENCES users(id) ON DELETE SET NULL,
	updated_by_id text REFERENCES users(id) ON DELETE SET NULL,
	created_at timestamp NOT NULL DEFAULT now(),
	updated_at timestamp NOT NULL DEFAULT now(),
	CONSTRAINT product_inventory_counts_quantity_nonnegative
		CHECK (quantity >= 0 AND quantity <> 'NaN'::numeric),
	CONSTRAINT product_inventory_counts_unit_cost_nonnegative
		CHECK (unit_cost >= 0 AND unit_cost <> 'NaN'::numeric)
);

CREATE UNIQUE INDEX IF NOT EXISTS product_inventory_counts_company_product_date_idx
	ON product_inventory_counts (company_id, product_service_id, counted_on);

CREATE INDEX IF NOT EXISTS product_inventory_counts_company_date_idx
	ON product_inventory_counts (company_id, counted_on);
