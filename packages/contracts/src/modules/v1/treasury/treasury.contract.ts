import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateTreasuryBankAccountSchema,
	CreateTreasuryBankTransactionSchema,
	CreateTreasuryTransferSchema,
	GetTreasuryCashPositionSchema,
	ImportTreasuryBankStatementSchema,
	ListTreasuryBankAccountsSchema,
	ListTreasuryBankTransactionsSchema,
	ListTreasuryReleaseUtilizationSchema,
	ReverseTreasuryBankTransactionSchema,
	TreasuryBankAccountIdSchema,
	TreasuryBankAccountSchema,
	TreasuryBankStatementImportResultSchema,
	TreasuryBankTransactionIdSchema,
	TreasuryBankTransactionSchema,
	TreasuryCashPositionSchema,
	TreasuryReleaseUtilizationSchema,
	TreasuryTransferResultSchema,
	UpdateTreasuryBankAccountSchema,
} from "./treasury.schema.js"

const TREASURY_TAG = "Treasury"

export const treasuryBankAccountsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/treasury/bank-accounts",
			summary: "List treasury bank accounts",
			tags: [TREASURY_TAG],
		})
		.input(ListTreasuryBankAccountsSchema.optional())
		.output(z.array(TreasuryBankAccountSchema)),
	create: oc
		.route({
			method: "POST",
			path: "/treasury/bank-accounts",
			summary: "Create treasury bank account",
			tags: [TREASURY_TAG],
		})
		.input(CreateTreasuryBankAccountSchema)
		.output(TreasuryBankAccountSchema),
	update: oc
		.route({
			method: "PATCH",
			path: "/treasury/bank-accounts/{id}",
			summary: "Update treasury bank account",
			tags: [TREASURY_TAG],
		})
		.input(UpdateTreasuryBankAccountSchema)
		.output(TreasuryBankAccountSchema),
	deactivate: oc
		.route({
			method: "POST",
			path: "/treasury/bank-accounts/{id}/deactivate",
			summary: "Deactivate treasury bank account",
			tags: [TREASURY_TAG],
		})
		.input(TreasuryBankAccountIdSchema)
		.output(TreasuryBankAccountSchema),
} as const

export const treasuryBankTransactionsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/treasury/bank-transactions",
			summary: "List treasury bank transactions",
			tags: [TREASURY_TAG],
		})
		.input(ListTreasuryBankTransactionsSchema.optional())
		.output(z.array(TreasuryBankTransactionSchema)),
	create: oc
		.route({
			method: "POST",
			path: "/treasury/bank-transactions",
			summary: "Create treasury bank transaction",
			tags: [TREASURY_TAG],
		})
		.input(CreateTreasuryBankTransactionSchema)
		.output(TreasuryBankTransactionSchema),
	importStatement: oc
		.route({
			method: "POST",
			path: "/treasury/bank-statements/import",
			summary: "Import a treasury bank statement CSV",
			tags: [TREASURY_TAG],
		})
		.input(ImportTreasuryBankStatementSchema)
		.output(TreasuryBankStatementImportResultSchema),
	createTransfer: oc
		.route({
			method: "POST",
			path: "/treasury/transfers",
			summary: "Record a treasury bank-to-bank transfer",
			tags: [TREASURY_TAG],
		})
		.input(CreateTreasuryTransferSchema)
		.output(TreasuryTransferResultSchema),
	reverse: oc
		.route({
			method: "POST",
			path: "/treasury/bank-transactions/{id}/reverse",
			summary: "Reverse a posted treasury bank transaction",
			tags: [TREASURY_TAG],
		})
		.input(ReverseTreasuryBankTransactionSchema)
		.output(TreasuryBankTransactionSchema),
	delete: oc
		.route({
			method: "DELETE",
			path: "/treasury/bank-transactions/{id}",
			summary: "Delete an unposted, unreconciled treasury bank transaction",
			tags: [TREASURY_TAG],
		})
		.input(TreasuryBankTransactionIdSchema)
		.output(TreasuryBankTransactionIdSchema),
} as const

export const treasuryCashPositionContract = {
	get: oc
		.route({
			method: "GET",
			path: "/treasury/cash-position",
			summary: "Get treasury cash position summary",
			tags: [TREASURY_TAG],
		})
		.input(GetTreasuryCashPositionSchema.optional())
		.output(TreasuryCashPositionSchema),
} as const

export const treasuryReleaseUtilizationContract = {
	list: oc
		.route({
			method: "GET",
			path: "/treasury/release-utilization",
			summary: "List treasury release utilization",
			tags: [TREASURY_TAG],
		})
		.input(ListTreasuryReleaseUtilizationSchema.optional())
		.output(z.array(TreasuryReleaseUtilizationSchema)),
} as const
