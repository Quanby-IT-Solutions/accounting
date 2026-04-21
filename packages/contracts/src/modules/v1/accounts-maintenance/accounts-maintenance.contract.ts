import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	AccountsMaintenanceChartAccountIdSchema,
	AccountsMaintenanceChartAccountSchema,
	AccountsMaintenanceCostCenterIdSchema,
	AccountsMaintenanceCostCenterSchema,
	AccountsMaintenanceFiscalYearIdSchema,
	AccountsMaintenanceFiscalYearSchema,
	AccountsMaintenanceFundSourceIdSchema,
	AccountsMaintenanceFundSourceSchema,
	CreateAccountsMaintenanceChartAccountSchema,
	CreateAccountsMaintenanceCostCenterSchema,
	CreateAccountsMaintenanceFiscalYearSchema,
	CreateAccountsMaintenanceFundSourceSchema,
	ListAccountsMaintenanceChartAccountsSchema,
	ListAccountsMaintenanceCostCentersSchema,
	ListAccountsMaintenanceFiscalYearsSchema,
	ListAccountsMaintenanceFundSourcesSchema,
	UpdateAccountsMaintenanceChartAccountSchema,
	UpdateAccountsMaintenanceCostCenterSchema,
	UpdateAccountsMaintenanceFiscalYearSchema,
	UpdateAccountsMaintenanceFundSourceSchema,
} from "./accounts-maintenance.schema.js"

const ACCOUNTS_MAINTENANCE_TAG = "Accounts Maintenance"

export const accountsMaintenanceChartAccountsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/accounts-maintenance/chart-accounts",
			summary: "List chart accounts for accounts maintenance",
			tags: [ACCOUNTS_MAINTENANCE_TAG],
		})
		.input(ListAccountsMaintenanceChartAccountsSchema.optional())
		.output(z.array(AccountsMaintenanceChartAccountSchema)),
	create: oc
		.route({
			method: "POST",
			path: "/accounts-maintenance/chart-accounts",
			summary: "Create chart account for accounts maintenance",
			tags: [ACCOUNTS_MAINTENANCE_TAG],
		})
		.input(CreateAccountsMaintenanceChartAccountSchema)
		.output(AccountsMaintenanceChartAccountSchema),
	update: oc
		.route({
			method: "PATCH",
			path: "/accounts-maintenance/chart-accounts/{id}",
			summary: "Update chart account for accounts maintenance",
			tags: [ACCOUNTS_MAINTENANCE_TAG],
		})
		.input(UpdateAccountsMaintenanceChartAccountSchema)
		.output(AccountsMaintenanceChartAccountSchema),
	deactivate: oc
		.route({
			method: "POST",
			path: "/accounts-maintenance/chart-accounts/{id}/deactivate",
			summary: "Deactivate chart account for accounts maintenance",
			tags: [ACCOUNTS_MAINTENANCE_TAG],
		})
		.input(AccountsMaintenanceChartAccountIdSchema)
		.output(AccountsMaintenanceChartAccountSchema),
} as const

export const accountsMaintenanceCostCentersContract = {
	list: oc
		.route({
			method: "GET",
			path: "/accounts-maintenance/cost-centers",
			summary: "List cost centers",
			tags: [ACCOUNTS_MAINTENANCE_TAG],
		})
		.input(ListAccountsMaintenanceCostCentersSchema.optional())
		.output(z.array(AccountsMaintenanceCostCenterSchema)),
	create: oc
		.route({
			method: "POST",
			path: "/accounts-maintenance/cost-centers",
			summary: "Create cost center",
			tags: [ACCOUNTS_MAINTENANCE_TAG],
		})
		.input(CreateAccountsMaintenanceCostCenterSchema)
		.output(AccountsMaintenanceCostCenterSchema),
	update: oc
		.route({
			method: "PATCH",
			path: "/accounts-maintenance/cost-centers/{id}",
			summary: "Update cost center",
			tags: [ACCOUNTS_MAINTENANCE_TAG],
		})
		.input(UpdateAccountsMaintenanceCostCenterSchema)
		.output(AccountsMaintenanceCostCenterSchema),
	delete: oc
		.route({
			method: "DELETE",
			path: "/accounts-maintenance/cost-centers/{id}",
			summary: "Delete cost center",
			tags: [ACCOUNTS_MAINTENANCE_TAG],
		})
		.input(AccountsMaintenanceCostCenterIdSchema)
		.output(
			z.object({
				message: z.string(),
				id: z.string(),
			})
		),
} as const

export const accountsMaintenanceFiscalYearsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/accounts-maintenance/fiscal-years",
			summary: "List fiscal years",
			tags: [ACCOUNTS_MAINTENANCE_TAG],
		})
		.input(ListAccountsMaintenanceFiscalYearsSchema.optional())
		.output(z.array(AccountsMaintenanceFiscalYearSchema)),
	create: oc
		.route({
			method: "POST",
			path: "/accounts-maintenance/fiscal-years",
			summary: "Create fiscal year",
			tags: [ACCOUNTS_MAINTENANCE_TAG],
		})
		.input(CreateAccountsMaintenanceFiscalYearSchema)
		.output(AccountsMaintenanceFiscalYearSchema),
	update: oc
		.route({
			method: "PATCH",
			path: "/accounts-maintenance/fiscal-years/{year}",
			summary: "Update fiscal year",
			tags: [ACCOUNTS_MAINTENANCE_TAG],
		})
		.input(UpdateAccountsMaintenanceFiscalYearSchema)
		.output(AccountsMaintenanceFiscalYearSchema),
	deactivate: oc
		.route({
			method: "POST",
			path: "/accounts-maintenance/fiscal-years/{year}/deactivate",
			summary: "Deactivate fiscal year",
			tags: [ACCOUNTS_MAINTENANCE_TAG],
		})
		.input(AccountsMaintenanceFiscalYearIdSchema)
		.output(AccountsMaintenanceFiscalYearSchema),
} as const

export const accountsMaintenanceFundSourcesContract = {
	list: oc
		.route({
			method: "GET",
			path: "/accounts-maintenance/fund-sources",
			summary: "List fund sources",
			tags: [ACCOUNTS_MAINTENANCE_TAG],
		})
		.input(ListAccountsMaintenanceFundSourcesSchema.optional())
		.output(z.array(AccountsMaintenanceFundSourceSchema)),
	create: oc
		.route({
			method: "POST",
			path: "/accounts-maintenance/fund-sources",
			summary: "Create fund source",
			tags: [ACCOUNTS_MAINTENANCE_TAG],
		})
		.input(CreateAccountsMaintenanceFundSourceSchema)
		.output(AccountsMaintenanceFundSourceSchema),
	update: oc
		.route({
			method: "PATCH",
			path: "/accounts-maintenance/fund-sources/{id}",
			summary: "Update fund source",
			tags: [ACCOUNTS_MAINTENANCE_TAG],
		})
		.input(UpdateAccountsMaintenanceFundSourceSchema)
		.output(AccountsMaintenanceFundSourceSchema),
	deactivate: oc
		.route({
			method: "POST",
			path: "/accounts-maintenance/fund-sources/{id}/deactivate",
			summary: "Deactivate fund source",
			tags: [ACCOUNTS_MAINTENANCE_TAG],
		})
		.input(AccountsMaintenanceFundSourceIdSchema)
		.output(AccountsMaintenanceFundSourceSchema),
} as const
