ALTER TABLE "users"
	ADD COLUMN IF NOT EXISTS "restricted_redirect_path" text NOT NULL DEFAULT '/dashboard';

CREATE TABLE IF NOT EXISTS "user_page_access" (
	"user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
	"route_path" text NOT NULL,
	"granted_by_id" text REFERENCES "users"("id") ON DELETE SET NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "user_page_access_pk" PRIMARY KEY ("user_id", "route_path")
);

CREATE INDEX IF NOT EXISTS "user_page_access_user_idx" ON "user_page_access" ("user_id");
CREATE INDEX IF NOT EXISTS "user_page_access_route_idx" ON "user_page_access" ("route_path");

WITH routes(route_path) AS (
	VALUES
		('/dashboard'),
		('/account'),
		('/accounting'),
		('/accounting/company-profile'),
		('/accounting/chart-of-accounts'),
		('/accounting/tax-configuration'),
		('/accounting/products-services'),
		('/accounting/customers'),
		('/accounting/user-management'),
		('/accounting/users-roles'),
		('/accounting/receipt-template'),
		('/accounting/sales-invoice'),
		('/accounting/payments'),
		('/accounting/discounts'),
		('/accounting/void-transactions'),
		('/accounting/refund-transactions'),
		('/accounting/sales-return'),
		('/accounting/x-reading'),
		('/accounting/z-reading'),
		('/accounting/general-journal'),
		('/accounting/general-ledger'),
		('/accounting/opening-trial-balance'),
		('/accounting/trial-balance'),
		('/accounting/financial-statements'),
		('/accounting/bir-reports'),
		('/accounting/bi-analytics'),
		('/accounting/task-manager'),
		('/accounting/audit-trail'),
		('/accounting/backup-disaster-recovery')
)
INSERT INTO "user_page_access" ("user_id", "route_path")
SELECT u."id", routes.route_path
FROM "users" u
CROSS JOIN routes
WHERE u."role" = 'super_administrator'
ON CONFLICT ("user_id", "route_path") DO NOTHING;
