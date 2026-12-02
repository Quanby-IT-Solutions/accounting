import { BadRequestException } from "@nestjs/common"
import { sql } from "drizzle-orm"

import type { InvoicePostingCosts } from "@/modules/document-archive/archive-types"

export type OriginalReturnCostAllocation = {
	protocol: "invoice-return-cost-v1"
	source: "captured" | "legacy_single_line"
	invoiceLineId: number
	lineNo: number
	quantityReturned: string
	costAmount: string
	inventoryAccountId: number | null
	cogsAccountId: number | null
	inventoryAccountCode: string | null
	cogsAccountCode: string | null
}
type Transaction = { execute(query: any): Promise<any> }
type JournalLine = {
	accountCode: string
	primaryAccountId: number | null
	accountType: string | null
	debit: string
	credit: string
}
const rows = (result: any): any[] => (Array.isArray(result) ? result : (result?.rows ?? []))
const review = () =>
	new BadRequestException(
		"Original inventory cost evidence needs review before restocking this return. Issue the financial credit without restocking, or review the original posting; today's catalog cost cannot be substituted."
	)
function scaled(value: unknown, digits: number): bigint {
	const match = /^(\d+)(?:\.(\d+))?$/.exec(String(value ?? ""))
	if (!match || (match[2]?.length ?? 0) > digits) throw review()
	return BigInt(match[1]!) * 10n ** BigInt(digits) + BigInt((match[2] ?? "").padEnd(digits, "0"))
}
const money = (value: bigint) => `${value / 100n}.${String(value % 100n).padStart(2, "0")}`
const quantity = (value: bigint) => `${value / 10000n}.${String(value % 10000n).padStart(4, "0")}`
const roundedShare = (cost: bigint, returned: bigint, sold: bigint) =>
	(cost * returned + sold / 2n) / sold

/** Caller holds the original invoice row lock through credit posting and snapshot creation. */
export async function resolveOriginalReturnCost(
	tx: Transaction,
	input: {
		companyId: string
		invoiceId: number
		invoiceLineId: number
		originalJournalEntryId: number
		quantityReturned: string | number
		excludeReturnId?: number
	}
): Promise<OriginalReturnCostAllocation> {
	const [original] = rows(
		await tx.execute(sql`
		SELECT i.id, i.branch_id AS "branchId", i.canonical_journal_entry_id AS "journalEntryId",
		 (SELECT jsonb_agg(jsonb_build_object('id',l.id,'lineNo',l.line_no,'quantity',l.quantity::text) ORDER BY l.line_no)
		 FROM sales_invoice_line l WHERE l.sales_invoice_id=i.id) AS lines,
		 (SELECT d.snapshot FROM transaction_documents d WHERE d.company_id=i.company_id AND d.invoice_id=i.id
		 AND d.kind='invoice' AND d.event='invoice_posted' ORDER BY d.created_at,d.id LIMIT 1) AS snapshot
		FROM sales_invoice i WHERE i.id=${input.invoiceId} AND i.company_id=${input.companyId}
		AND i.canonical_journal_entry_id=${input.originalJournalEntryId}
	`)
	)
	if (!original || !Array.isArray(original.lines)) throw review()
	const selected = original.lines.find((line: any) => line.id === input.invoiceLineId)
	if (!selected) throw review()
	const returned = scaled(input.quantityReturned, 4),
		sold = scaled(selected.quantity, 4)
	if (returned <= 0n || sold <= 0n || returned > sold) throw review()
	const journal = rows(
		await tx.execute(sql`
		SELECT f.account_code AS "accountCode", ca.id AS "primaryAccountId",
		 coalesce(ca.account_type::text, f.classification) AS "accountType",
		 sum(l.debit_amount)::text AS debit, sum(l.credit_amount)::text AS credit
		FROM gl_journal_entries j JOIN gl_journal_entry_lines l ON l.entry_id=j.id
		JOIN finance_chart_accounts f ON f.id=l.account_id
		LEFT JOIN chart_of_accounts ca ON ca.company_id=j.company_id AND ca.account_code=f.account_code
		WHERE j.id=${input.originalJournalEntryId} AND j.company_id=${input.companyId} AND j.status='Posted'
		AND j.branch_id IS NOT DISTINCT FROM ${original.branchId ?? null}
		AND j.source_module='sales-invoice' AND j.source_document_id=${String(input.invoiceId)}
		GROUP BY f.account_code,ca.id,ca.account_type,f.classification
	`)
	) as JournalLine[]
	if (!journal.length) throw review()
	const captured = original.snapshot?.postingCosts as InvoicePostingCosts | undefined
	let source: OriginalReturnCostAllocation["source"] = "captured"
	let facts: InvoicePostingCosts["lines"][number]
	if (captured !== undefined) {
		if (
			captured.protocol !== "invoice-posting-cost-v1" ||
			captured.companyId !== input.companyId ||
			captured.invoiceId !== input.invoiceId ||
			captured.journalEntryId !== input.originalJournalEntryId ||
			!Array.isArray(captured.lines) ||
			captured.lines.length !== original.lines.length
		)
			throw review()
		const ids = new Set<number>()
		for (const line of captured.lines) {
			const stored = original.lines.find(
				(candidate: any) => candidate.id === line.invoiceLineId && candidate.lineNo === line.lineNo
			)
			if (
				!stored ||
				ids.has(line.invoiceLineId) ||
				scaled(stored.quantity, 4) !== scaled(line.quantity, 4)
			)
				throw review()
			ids.add(line.invoiceLineId)
			scaled(line.costAmount, 2)
		}
		facts = captured.lines.find(line => line.invoiceLineId === input.invoiceLineId)!
		if (!facts) throw review()
	} else {
		source = "legacy_single_line"
		if (original.lines.length !== 1) throw review()
		const expenses = journal.filter(
			line =>
				(line.accountCode === "5000" || line.accountType?.toLowerCase() === "expense") &&
				scaled(line.debit, 2) > 0n
		)
		const inventories = journal.filter(
			line =>
				(line.accountCode === "1300" || line.accountType?.toLowerCase() === "asset") &&
				scaled(line.credit, 2) > 0n
		)
		if (expenses.length === 0 && inventories.length === 0)
			facts = {
				...selected,
				invoiceLineId: selected.id,
				costAmount: "0.00",
				inventoryAccountId: null,
				cogsAccountId: null,
				inventoryAccountCode: null,
				cogsAccountCode: null,
			}
		else {
			if (
				expenses.length !== 1 ||
				inventories.length !== 1 ||
				scaled(expenses[0]!.debit, 2) !== scaled(inventories[0]!.credit, 2)
			)
				throw review()
			facts = {
				...selected,
				invoiceLineId: selected.id,
				costAmount: expenses[0]!.debit,
				inventoryAccountId: inventories[0]!.primaryAccountId,
				cogsAccountId: expenses[0]!.primaryAccountId,
				inventoryAccountCode: inventories[0]!.accountCode,
				cogsAccountCode: expenses[0]!.accountCode,
			}
		}
	}
	const cost = scaled(facts.costAmount, 2)
	const result = {
		protocol: "invoice-return-cost-v1" as const,
		source,
		invoiceLineId: input.invoiceLineId,
		lineNo: selected.lineNo,
		quantityReturned: quantity(returned),
		inventoryAccountId: facts.inventoryAccountId,
		cogsAccountId: facts.cogsAccountId,
		inventoryAccountCode: facts.inventoryAccountCode,
		cogsAccountCode: facts.cogsAccountCode,
	}
	if (cost === 0n) return { ...result, costAmount: "0.00" }
	if (
		!Number.isSafeInteger(facts.inventoryAccountId) ||
		Number(facts.inventoryAccountId) <= 0 ||
		!Number.isSafeInteger(facts.cogsAccountId) ||
		Number(facts.cogsAccountId) <= 0 ||
		facts.inventoryAccountId === facts.cogsAccountId
	)
		throw review()
	const inventory = journal.find(
		line =>
			line.accountCode === facts.inventoryAccountCode &&
			line.primaryAccountId === facts.inventoryAccountId
	)
	const cogs = journal.find(
		line =>
			line.accountCode === facts.cogsAccountCode && line.primaryAccountId === facts.cogsAccountId
	)
	if (!inventory || !cogs) throw review()
	const inventoryPool = captured
		? captured.lines
				.filter(line => line.inventoryAccountCode === facts.inventoryAccountCode)
				.reduce((sum, line) => sum + scaled(line.costAmount, 2), 0n)
		: cost
	const cogsPool = captured
		? captured.lines
				.filter(line => line.cogsAccountCode === facts.cogsAccountCode)
				.reduce((sum, line) => sum + scaled(line.costAmount, 2), 0n)
		: cost
	if (
		scaled(inventory.credit, 2) - scaled(inventory.debit, 2) !== inventoryPool ||
		scaled(cogs.debit, 2) - scaled(cogs.credit, 2) !== cogsPool
	)
		throw review()
	const previous = rows(
		await tx.execute(sql`
		SELECT r.id,r.sales_invoice_line_id AS "invoiceLineId",r.quantity_returned::text AS quantity,r.restock,
		 (SELECT a.adjustment_snapshot->'costAllocation' FROM adjustment_documents a
		 WHERE a.company_id=${input.companyId} AND a.original_sales_invoice_id=r.sales_invoice_id
		 AND a.source_module='sales-returns' AND a.source_record_id=r.id::text LIMIT 1) AS allocation,
		 (SELECT jsonb_agg(jsonb_build_object('accountCode',f.account_code,'debit',l.debit_amount::text,'credit',l.credit_amount::text))
		 FROM gl_journal_entries j JOIN gl_journal_entry_lines l ON l.entry_id=j.id JOIN finance_chart_accounts f ON f.id=l.account_id
		 WHERE j.id=r.reversal_journal_entry_id AND j.company_id=${input.companyId} AND j.status='Posted'
		 AND j.branch_id IS NOT DISTINCT FROM ${original.branchId ?? null}
		 AND j.source_module='sales-returns' AND j.source_document_id=r.id::text) AS "journalLines"
		FROM sales_returns r WHERE r.sales_invoice_id=${input.invoiceId} AND r.returned_at>to_timestamp(0)
		AND r.reversal_journal_entry_id IS NOT NULL AND r.id<>${input.excludeReturnId ?? -1}
		AND upper(trim(r.reason)) NOT LIKE '[REJECTED]%'
	`)
	)
	let usedLine = 0n,
		usedQuantity = 0n,
		usedInventory = 0n,
		usedCogs = 0n
	for (const prior of previous) {
		if (!prior.restock || scaled(prior.quantity, 4) === 0n) continue
		if (!Array.isArray(prior.journalLines)) throw review()
		const priorCogs = prior.journalLines
			.filter((line: any) => line.accountCode === facts.cogsAccountCode)
			.reduce((sum: bigint, line: any) => sum + scaled(line.credit, 2) - scaled(line.debit, 2), 0n)
		const priorInventory = prior.journalLines
			.filter((line: any) => line.accountCode === facts.inventoryAccountCode)
			.reduce((sum: bigint, line: any) => sum + scaled(line.debit, 2) - scaled(line.credit, 2), 0n)
		if (priorCogs < 0n || priorInventory < 0n) throw review()
		usedInventory += priorInventory
		usedCogs += priorCogs
		if (prior.invoiceLineId !== input.invoiceLineId) continue
		if (priorCogs !== priorInventory) throw review()
		if (
			captured &&
			(prior.allocation?.protocol !== "invoice-return-cost-v1" ||
				prior.allocation.invoiceLineId !== input.invoiceLineId ||
				prior.allocation.inventoryAccountId !== facts.inventoryAccountId ||
				prior.allocation.cogsAccountId !== facts.cogsAccountId ||
				scaled(prior.allocation.costAmount, 2) !== priorCogs)
		)
			throw review()
		usedLine += priorCogs
		usedQuantity += scaled(prior.quantity, 4)
	}
	if (
		usedQuantity + returned > sold ||
		usedLine > cost ||
		usedInventory > inventoryPool ||
		usedCogs > cogsPool
	)
		throw review()
	const amount = roundedShare(cost, usedQuantity + returned, sold) - usedLine
	if (
		amount < 0n ||
		amount > cost - usedLine ||
		amount > inventoryPool - usedInventory ||
		amount > cogsPool - usedCogs
	)
		throw review()
	return { ...result, costAmount: money(amount) }
}
