import assert from "node:assert/strict"
import { test } from "node:test"

import {
	ACCOUNTANT_APP_ROUTE_PATHS,
	APP_ROUTE_PATHS,
	COMPANY_ADMIN_APP_ROUTE_PATHS,
} from "../dist/app-routes.js"

test("client roles cannot grant platform client management to another client user", () => {
	assert.ok(APP_ROUTE_PATHS.includes("/accounting/client-workspaces"))
	assert.ok(!COMPANY_ADMIN_APP_ROUTE_PATHS.includes("/accounting/client-workspaces"))
	assert.ok(!ACCOUNTANT_APP_ROUTE_PATHS.includes("/accounting/client-workspaces"))
	for (const path of ["/dashboard", "/accounting/sales-invoice", "/accounting/credit-memo"]) {
		assert.ok(COMPANY_ADMIN_APP_ROUTE_PATHS.includes(path))
		assert.ok(ACCOUNTANT_APP_ROUTE_PATHS.includes(path))
	}
})
