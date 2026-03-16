import { oc } from "@orpc/contract"

import { departmentsContract } from "./departments/departments.contract.js"
import { v1Example } from "./examples/v1.example.js"
import { healthContract } from "./health/health.contract.js"
import { propertyCardsContract } from "./property-cards/property-cards.contract.js"
import { purchaseRequestsContract } from "./purchase-requests/purchase-requests.contract.js"
import { regSpiReportsContract } from "./reg-spi-reports/reg-spi-reports.contract.js"
import { usersContract } from "./users/users.contract.js"

/**
 * V1 contract router (versioned paths: /v1/todos, /v1/health, /v1/users)
 * Assembles all v1 feature contracts and applies the /v1 prefix
 */
export const v1Contract = oc.prefix("/v1").router(
	oc.router({
		health: healthContract,
		example: v1Example,
		users: usersContract,
		departments: departmentsContract,
		propertyCards: propertyCardsContract,
		purchaseRequests: purchaseRequestsContract,
		regSpiReports: regSpiReportsContract,
	})
)

export type V1Contract = typeof v1Contract
