BEGIN;

ALTER TABLE stock_cards
	ADD COLUMN IF NOT EXISTS inventory_item_id integer;

ALTER TABLE property_cards
	ADD COLUMN IF NOT EXISTS inventory_item_id integer;

ALTER TABLE ppelc_reports
	ADD COLUMN IF NOT EXISTS inventory_item_id integer;

ALTER TABLE spc_reports
	ADD COLUMN IF NOT EXISTS inventory_item_id integer;

ALTER TABLE splc_reports
	ADD COLUMN IF NOT EXISTS inventory_item_id integer;

DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint WHERE conname = 'stock_cards_inventory_item_id_items_id_fk'
	) THEN
		ALTER TABLE stock_cards
			ADD CONSTRAINT stock_cards_inventory_item_id_items_id_fk
			FOREIGN KEY (inventory_item_id) REFERENCES items(id) ON DELETE SET NULL;
	END IF;
END $$;

DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint WHERE conname = 'property_cards_inventory_item_id_items_id_fk'
	) THEN
		ALTER TABLE property_cards
			ADD CONSTRAINT property_cards_inventory_item_id_items_id_fk
			FOREIGN KEY (inventory_item_id) REFERENCES items(id) ON DELETE SET NULL;
	END IF;
END $$;

DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint WHERE conname = 'ppelc_reports_inventory_item_id_items_id_fk'
	) THEN
		ALTER TABLE ppelc_reports
			ADD CONSTRAINT ppelc_reports_inventory_item_id_items_id_fk
			FOREIGN KEY (inventory_item_id) REFERENCES items(id) ON DELETE SET NULL;
	END IF;
END $$;

DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint WHERE conname = 'spc_reports_inventory_item_id_items_id_fk'
	) THEN
		ALTER TABLE spc_reports
			ADD CONSTRAINT spc_reports_inventory_item_id_items_id_fk
			FOREIGN KEY (inventory_item_id) REFERENCES items(id) ON DELETE SET NULL;
	END IF;
END $$;

DO $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM pg_constraint WHERE conname = 'splc_reports_inventory_item_id_items_id_fk'
	) THEN
		ALTER TABLE splc_reports
			ADD CONSTRAINT splc_reports_inventory_item_id_items_id_fk
			FOREIGN KEY (inventory_item_id) REFERENCES items(id) ON DELETE SET NULL;
	END IF;
END $$;

CREATE INDEX IF NOT EXISTS stock_cards_inventory_item_id_idx
	ON stock_cards (inventory_item_id);

CREATE INDEX IF NOT EXISTS property_cards_inventory_item_id_idx
	ON property_cards (inventory_item_id);

CREATE INDEX IF NOT EXISTS ppelc_reports_inventory_item_id_idx
	ON ppelc_reports (inventory_item_id);

CREATE INDEX IF NOT EXISTS spc_reports_inventory_item_id_idx
	ON spc_reports (inventory_item_id);

CREATE INDEX IF NOT EXISTS splc_reports_inventory_item_id_idx
	ON splc_reports (inventory_item_id);

COMMIT;
