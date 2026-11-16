-- Retain immutable document evidence after an explicitly authorized source
-- deletion. No source/document rows, IDs, snapshots, bytes or guards are changed.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SELECT pg_advisory_xact_lock(7193161600);
LOCK TABLE public.transaction_documents IN ACCESS EXCLUSIVE MODE;

DO $retention$
DECLARE
  link record;
  invoice_column smallint;
  payment_column smallint;
BEGIN
  SELECT attnum INTO invoice_column FROM pg_attribute
    WHERE attrelid='public.transaction_documents'::regclass AND attname='invoice_id' AND NOT attisdropped;
  SELECT attnum INTO payment_column FROM pg_attribute
    WHERE attrelid='public.transaction_documents'::regclass AND attname='payment_id' AND NOT attisdropped;
  IF invoice_column IS NULL OR payment_column IS NULL THEN
    RAISE EXCEPTION 'OVERRIDE_DELETE_ARCHIVE_SCHEMA_INCOMPATIBLE' USING ERRCODE='55000';
  END IF;

  -- Inspect every source-ID FK before dropping any. A same-name, composite or
  -- unexpected target constraint must never be removed by this migration.
  FOR link IN
    SELECT c.conname,c.conkey,c.confkey,c.confdeltype,c.convalidated,
      target.relname AS target_table,target_ns.nspname AS target_schema,
      target_id.attname AS target_column
    FROM pg_constraint c
    JOIN pg_class target ON target.oid=c.confrelid
    JOIN pg_namespace target_ns ON target_ns.oid=target.relnamespace
    LEFT JOIN pg_attribute target_id ON target_id.attrelid=c.confrelid AND target_id.attnum=c.confkey[1]
    WHERE c.conrelid='public.transaction_documents'::regclass AND c.contype='f'
      AND c.conkey && ARRAY[invoice_column,payment_column]::smallint[]
  LOOP
    IF cardinality(link.conkey)<>1 OR cardinality(link.confkey)<>1
      OR link.confdeltype<>'r' OR NOT link.convalidated
      OR link.target_schema<>'public' OR link.target_column<>'id'
      OR NOT (
        (link.conkey=ARRAY[invoice_column]::smallint[] AND link.target_table IN ('sales_invoice','sales_invoices'))
        OR (link.conkey=ARRAY[payment_column]::smallint[] AND link.target_table='sales_payments')
      ) THEN
      RAISE EXCEPTION 'OVERRIDE_DELETE_ARCHIVE_FOREIGN_KEY_INCOMPATIBLE' USING ERRCODE='55000';
    END IF;
  END LOOP;

  FOR link IN
    SELECT c.conname FROM pg_constraint c
    WHERE c.conrelid='public.transaction_documents'::regclass AND c.contype='f'
      AND c.conkey && ARRAY[invoice_column,payment_column]::smallint[]
  LOOP
    EXECUTE format('ALTER TABLE public.transaction_documents DROP CONSTRAINT %I',link.conname);
  END LOOP;
END;
$retention$;
COMMIT;
