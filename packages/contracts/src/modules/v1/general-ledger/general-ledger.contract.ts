import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateGlChartAccountSchema,
	CreateGlCurrencySchema,
	CreateGlJournalEntrySchema,
	CreateGlPeriodSchema,
	ExportGlLedgerSchema,
	GetGlAccountLedgerSchema,
	GetGlLedgerBookSchema,
	GlAccountBalanceTrendSchema,
	GlAccountLedgerSchema,
	GlChartAccountIdSchema,
	GlChartAccountSchema,
	GlCurrencyIdSchema,
	GlCurrencySchema,
	GlJournalEntryIdSchema,
	GlJournalEntrySchema,
	GlLedgerBookSectionSchema,
	GlLedgerExportSchema,
	GlPeriodSchema,
	ListGlAccountBalanceTrendSchema,
	ListGlChartAccountsSchema,
	ListGlCurrenciesSchema,
	ListGlJournalEntriesSchema,
	ListGlPeriodsSchema,
	PostGlJournalEntrySchema,
	ReverseGlJournalEntrySchema,
	ReviewGlJournalEntrySchema,
	UpdateGlChartAccountSchema,
	UpdateGlCurrencySchema,
	UpdateGlJournalEntrySchema,
	UpdateGlPeriodStatusSchema,
} from "./general-ledger.schema.js"

const GENERAL_LEDGER_TAG = "General Ledger"

export const glChartAccountsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/general-ledger/chart-accounts",
			summary: "List chart of accounts",
			tags: [GENERAL_LEDGER_TAG],
		})
		.input(ListGlChartAccountsSchema.optional())
		.output(z.array(GlChartAccountSchema)),
	create: oc
		.route({
			method: "POST",
			path: "/general-ledger/chart-accounts",
			summary: "Create chart account",
			tags: [GENERAL_LEDGER_TAG],
		})
		.input(CreateGlChartAccountSchema)
		.output(GlChartAccountSchema),
	update: oc
		.route({
			method: "PATCH",
			path: "/general-ledger/chart-accounts/{id}",
			summary: "Update chart account",
			tags: [GENERAL_LEDGER_TAG],
		})
		.input(UpdateGlChartAccountSchema)
		.output(GlChartAccountSchema),
	deactivate: oc
		.route({
			method: "POST",
			path: "/general-ledger/chart-accounts/{id}/deactivate",
			summary: "Deactivate chart account",
			tags: [GENERAL_LEDGER_TAG],
		})
		.input(GlChartAccountIdSchema)
		.output(GlChartAccountSchema),
} as const

export const glJournalEntriesContract = {
	list: oc
		.route({
			method: "GET",
			path: "/general-ledger/journal-entries",
			summary: "List journal entries",
			tags: [GENERAL_LEDGER_TAG],
		})
		.input(ListGlJournalEntriesSchema.optional())
		.output(z.array(GlJournalEntrySchema)),
	create: oc
		.route({
			method: "POST",
			path: "/general-ledger/journal-entries",
			summary: "Create journal entry",
			tags: [GENERAL_LEDGER_TAG],
		})
		.input(CreateGlJournalEntrySchema)
		.output(GlJournalEntrySchema),
	update: oc
		.route({
			method: "PATCH",
			path: "/general-ledger/journal-entries/{id}",
			summary: "Update journal entry",
			tags: [GENERAL_LEDGER_TAG],
		})
		.input(UpdateGlJournalEntrySchema)
		.output(GlJournalEntrySchema),
	post: oc
		.route({
			method: "POST",
			path: "/general-ledger/journal-entries/{id}/post",
			summary: "Post journal entry",
			tags: [GENERAL_LEDGER_TAG],
		})
		.input(PostGlJournalEntrySchema)
		.output(GlJournalEntrySchema),
	reverse: oc
		.route({
			method: "POST",
			path: "/general-ledger/journal-entries/{id}/reverse",
			summary: "Create a reversing journal entry linked to the original",
			tags: [GENERAL_LEDGER_TAG],
		})
		.input(ReverseGlJournalEntrySchema)
		.output(GlJournalEntrySchema),
	review: oc
		.route({
			method: "POST",
			path: "/general-ledger/journal-entries/{id}/review",
			summary: "Submit a draft journal entry for review",
			tags: [GENERAL_LEDGER_TAG],
		})
		.input(ReviewGlJournalEntrySchema)
		.output(GlJournalEntrySchema),
	delete: oc
		.route({
			method: "DELETE",
			path: "/general-ledger/journal-entries/{id}",
			summary: "Delete journal entry",
			tags: [GENERAL_LEDGER_TAG],
		})
		.input(GlJournalEntryIdSchema)
		.output(z.void()),
} as const

export const glPeriodsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/general-ledger/periods",
			summary: "List ledger periods",
			tags: [GENERAL_LEDGER_TAG],
		})
		.input(ListGlPeriodsSchema.optional())
		.output(z.array(GlPeriodSchema)),
	create: oc
		.route({
			method: "POST",
			path: "/general-ledger/periods",
			summary: "Create ledger period",
			tags: [GENERAL_LEDGER_TAG],
		})
		.input(CreateGlPeriodSchema)
		.output(GlPeriodSchema),
	open: oc
		.route({
			method: "POST",
			path: "/general-ledger/periods/{id}/open",
			summary: "Open ledger period",
			tags: [GENERAL_LEDGER_TAG],
		})
		.input(UpdateGlPeriodStatusSchema)
		.output(GlPeriodSchema),
	close: oc
		.route({
			method: "POST",
			path: "/general-ledger/periods/{id}/close",
			summary: "Close ledger period",
			tags: [GENERAL_LEDGER_TAG],
		})
		.input(UpdateGlPeriodStatusSchema)
		.output(GlPeriodSchema),
} as const

export const glCurrenciesContract = {
	list: oc
		.route({
			method: "GET",
			path: "/general-ledger/currencies",
			summary: "List ledger currencies",
			tags: [GENERAL_LEDGER_TAG],
		})
		.input(ListGlCurrenciesSchema.optional())
		.output(z.array(GlCurrencySchema)),
	create: oc
		.route({
			method: "POST",
			path: "/general-ledger/currencies",
			summary: "Create currency",
			tags: [GENERAL_LEDGER_TAG],
		})
		.input(CreateGlCurrencySchema)
		.output(GlCurrencySchema),
	update: oc
		.route({
			method: "PATCH",
			path: "/general-ledger/currencies/{currencyCode}",
			summary: "Update currency",
			tags: [GENERAL_LEDGER_TAG],
		})
		.input(UpdateGlCurrencySchema)
		.output(GlCurrencySchema),
	delete: oc
		.route({
			method: "DELETE",
			path: "/general-ledger/currencies/{currencyCode}",
			summary: "Delete currency",
			tags: [GENERAL_LEDGER_TAG],
		})
		.input(GlCurrencyIdSchema)
		.output(z.void()),
} as const

export const glAccountBalancesContract = {
	trend: oc
		.route({
			method: "GET",
			path: "/general-ledger/account-balances/trend",
			summary: "List account balance trends",
			tags: [GENERAL_LEDGER_TAG],
		})
		.input(ListGlAccountBalanceTrendSchema.optional())
		.output(z.array(GlAccountBalanceTrendSchema)),
	ledger: oc
		.route({
			method: "GET",
			path: "/general-ledger/account-balances/ledger",
			summary: "Account ledger with beginning, running, and ending balances",
			tags: [GENERAL_LEDGER_TAG],
		})
		.input(GetGlAccountLedgerSchema)
		.output(GlAccountLedgerSchema),
	book: oc
		.route({
			method: "GET",
			path: "/general-ledger/account-balances/book",
			summary: "Per-account monthly general ledger",
			tags: [GENERAL_LEDGER_TAG],
		})
		.input(GetGlLedgerBookSchema)
		.output(z.array(GlLedgerBookSectionSchema)),
} as const

export const glLedgerContract = {
	export: oc
		.route({
			method: "POST",
			path: "/general-ledger/ledger/export",
			summary: "Export posted ledger activity for the selected filters",
			tags: [GENERAL_LEDGER_TAG],
		})
		.input(ExportGlLedgerSchema)
		.output(GlLedgerExportSchema),
} as const
