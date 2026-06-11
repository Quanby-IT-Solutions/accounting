CREATE TYPE pos_terminal_status AS ENUM ('draft', 'active', 'for_review', 'archived');

ALTER TABLE pos_terminals
	ADD COLUMN IF NOT EXISTS sequence_prefix  text,
	ADD COLUMN IF NOT EXISTS sequence_start   integer,
	ADD COLUMN IF NOT EXISTS sequence_end     integer,
	ADD COLUMN IF NOT EXISTS sequence_next    integer,
	ADD COLUMN IF NOT EXISTS status           pos_terminal_status NOT NULL DEFAULT 'active',
	ADD COLUMN IF NOT EXISTS notes            text;

CREATE UNIQUE INDEX IF NOT EXISTS pos_terminals_serial_idx ON pos_terminals (serial_no);

UPDATE pos_terminals SET status = CASE WHEN is_active THEN 'active' ELSE 'archived' END;
