-- Deployment order: deploy role-only readers/writers and drain ALL older
-- application processes before setting app.retire_legacy_user_type = 'true'.
-- Do not use a generic schema push to bypass these checks on an existing DB.
-- This migration never derives, updates, or grants role/isAdmin permissions.
DO $retire_user_type$
DECLARE
	users_oid oid := to_regclass('public.users');
	legacy_type_oid oid := to_regtype('public.user_type');
	legacy_array_oid oid;
	legacy_attnum smallint;
	legacy_column_type oid;
	legacy_default_oid oid;
BEGIN
	IF users_oid IS NOT NULL THEN
		SELECT attnum, atttypid INTO legacy_attnum, legacy_column_type
		FROM pg_catalog.pg_attribute
		WHERE attrelid = users_oid AND attname = 'user_type' AND NOT attisdropped;
	END IF;
	-- Fresh schemas and retries require no destructive operation or opt-in.
	IF legacy_attnum IS NULL AND legacy_type_oid IS NULL THEN RETURN; END IF;
	IF current_setting('app.retire_legacy_user_type', true) IS DISTINCT FROM 'true' THEN
		RAISE EXCEPTION 'USER_TYPE_RETIREMENT_REQUIRES_ROLE_ONLY_DEPLOYMENT'
			USING ERRCODE = '55000';
	END IF;
	IF users_oid IS NULL THEN
		RAISE EXCEPTION 'USER_TYPE_RETIREMENT_REQUIRES_HEALTHY_ROLES' USING ERRCODE = '55000';
	END IF;
	PERFORM set_config('lock_timeout', '5s', true);
	PERFORM set_config('statement_timeout', '30s', true);
	LOCK TABLE public.users IN ACCESS EXCLUSIVE MODE;
	-- A concurrent retirement may have completed while the table lock waited.
	legacy_type_oid := to_regtype('public.user_type');
	SELECT attnum, atttypid INTO legacy_attnum, legacy_column_type
	FROM pg_catalog.pg_attribute
	WHERE attrelid = users_oid AND attname = 'user_type' AND NOT attisdropped;
	IF legacy_attnum IS NULL AND legacy_type_oid IS NULL THEN RETURN; END IF;
	IF NOT EXISTS (
		SELECT 1 FROM pg_catalog.pg_attribute
		WHERE attrelid = users_oid AND attname = 'role' AND NOT attisdropped
			AND attnotnull AND atttypid = to_regtype('public.user_role')
	) OR NOT EXISTS (
		SELECT 1 FROM pg_catalog.pg_attribute
		WHERE attrelid = users_oid AND attname = 'isAdmin' AND NOT attisdropped
			AND attnotnull AND atttypid = 'boolean'::regtype
	) THEN
		RAISE EXCEPTION 'USER_TYPE_RETIREMENT_REQUIRES_HEALTHY_ROLES' USING ERRCODE = '55000';
	END IF;
	IF EXISTS (
		SELECT 1 FROM public.users
		WHERE role IS NULL OR role::text NOT IN ('super_administrator', 'accountant')
			OR "isAdmin" IS NULL
	) THEN
		RAISE EXCEPTION 'USER_TYPE_RETIREMENT_REQUIRES_HEALTHY_ROLES' USING ERRCODE = '55000';
	END IF;
	IF legacy_attnum IS NOT NULL THEN
		IF legacy_column_type IS DISTINCT FROM legacy_type_oid THEN
			RAISE EXCEPTION 'USER_TYPE_RETIREMENT_UNEXPECTED_COLUMN_TYPE' USING ERRCODE = '55000';
		END IF;
		SELECT oid INTO legacy_default_oid FROM pg_catalog.pg_attrdef
		WHERE adrelid = users_oid AND adnum = legacy_attnum;
		-- A DROP COLUMN also removes local indexes/constraints automatically.
		-- Refuse those too; only the column's own default is expected here.
		IF EXISTS (
			SELECT 1 FROM pg_catalog.pg_depend
			WHERE refclassid = 'pg_catalog.pg_class'::regclass
				AND refobjid = users_oid AND refobjsubid = legacy_attnum
				AND NOT (classid = 'pg_catalog.pg_attrdef'::regclass
					AND objid = COALESCE(legacy_default_oid, 0))
		) THEN
			RAISE EXCEPTION 'USER_TYPE_RETIREMENT_COLUMN_DEPENDENCIES' USING ERRCODE = '55000';
		END IF;
	END IF;
	IF legacy_type_oid IS NOT NULL THEN
		SELECT typarray INTO legacy_array_oid FROM pg_catalog.pg_type
		WHERE oid = legacy_type_oid AND typtype = 'e';
		IF legacy_array_oid IS NULL THEN
			RAISE EXCEPTION 'USER_TYPE_RETIREMENT_UNEXPECTED_ENUM_TYPE' USING ERRCODE = '55000';
		END IF;
		IF EXISTS (
			SELECT 1 FROM pg_catalog.pg_depend
			WHERE refclassid = 'pg_catalog.pg_type'::regclass
				AND refobjid IN (legacy_type_oid, legacy_array_oid)
				AND NOT (
					(classid = 'pg_catalog.pg_class'::regclass
						AND objid = users_oid AND objsubid = COALESCE(legacy_attnum, 0))
					OR (classid = 'pg_catalog.pg_attrdef'::regclass
						AND objid = COALESCE(legacy_default_oid, 0))
					OR (classid = 'pg_catalog.pg_type'::regclass
						AND objid = legacy_array_oid AND deptype = 'i')
				)
		) THEN
			RAISE EXCEPTION 'USER_TYPE_RETIREMENT_ENUM_DEPENDENCIES' USING ERRCODE = '55000';
		END IF;
	END IF;
	IF legacy_attnum IS NOT NULL THEN
		ALTER TABLE public.users DROP COLUMN user_type RESTRICT;
	END IF;
	IF legacy_type_oid IS NOT NULL THEN
		DROP TYPE public.user_type RESTRICT;
	END IF;
END;
$retire_user_type$;
