import { BadRequestException, ConflictException, Injectable } from "@nestjs/common"
import { sql, type SQL } from "drizzle-orm"

import { createDBClient, type DBClient } from "@repo/db/client"
import { auditLogs } from "@repo/db/schema"

import {
	assertOverrideInput,
	canonicalJson,
	DELETE_TABLES,
	planOverrideDeletion,
	type OverrideData,
	type OverrideDeleteInput,
	type OverrideDeletePlan,
	type OverrideRow,
} from "./override-delete-graph"
import { assertOverrideDeleteActor, type OverrideDeleteActor } from "./override-delete.auth"
import { requireOverrideDeleteRetentionSchema } from "./schema-command"

type Executor = Pick<DBClient, "execute" | "insert">
function boundedExecutor(db: Executor, deadline: number): Executor {
	const check = () => {
		if (Date.now() >= deadline)
			throw new ConflictException(
				"The deletion exceeded its short transaction budget. No records were removed; reload the preview and retry."
			)
	}
	return {
		execute: (async (statement: SQL) => {
			check()
			const result = await db.execute(statement)
			check()
			return result
		}) as Executor["execute"],
		insert: db.insert.bind(db),
	}
}
const results = <T>(value: unknown): T[] =>
	(Array.isArray(value) ? value : ((value as { rows?: T[] } | null)?.rows ?? [])) as T[]
const CHILD_PARENTS: Record<string, [string, string]> = {
	sales_invoice_line: ["sales_invoice", "sales_invoice_id"],
	sales_payments: ["sales_invoice", "sales_invoice_id"],
	sales_discounts: ["sales_invoice", "sales_invoice_id"],
	void_transactions: ["sales_invoice", "sales_invoice_id"],
	sales_returns: ["sales_invoice", "sales_invoice_id"],
	refund_transactions: ["sales_invoice", "sales_invoice_id"],
	purchase_invoice_line: ["purchase_invoice", "supplier_invoice_id"],
	ap_purchase_order_lines: ["ap_purchase_orders", "purchase_order_id"],
	gl_journal_entry_lines: ["gl_journal_entries", "entry_id"],
	journal_batch_lines: ["journal_batches", "batch_id"],
	journal_batch_audit_events: ["journal_batches", "batch_id"],
	bir_report_lines: ["bir_report_runs", "report_run_id"],
	ewt_return_details: ["ewt_returns", "return_id"],
	treasury_bank_transactions: ["gl_journal_entries", "journal_entry_id"],
}
const GUARD_TABLES = [
	"adjustment_documents",
	"final_withholding_events",
	"final_withholding_remittances",
	"tax_computation_records",
	"treasury_bank_transactions",
	"ewt_return_details",
	"bir_report_lines",
	"bir_form_records",
	"transaction_documents",
] as const
const LOAD_TABLES = [...new Set([...DELETE_TABLES, ...GUARD_TABLES])].sort()
// NOWAIT is intentional: normal posting does not use override advisory locks.
// A bounded override must freeze new logical/JSON dependencies as well as FKs,
// and must fail immediately rather than deadlock against an in-flight posting.
const FREEZE_TABLES = [...new Set([...LOAD_TABLES, "bir_report_runs", "ewt_returns"])].sort()
const idsSql = (ids: number[]) =>
	sql.join(
		ids.map(id => sql`${id}`),
		sql`, `
	)

const EXPECTED_FOREIGN_KEYS = new Set([
	"sales_invoice_line.sales_invoice_id>sales_invoice",
	"sales_discounts.sales_invoice_id>sales_invoice",
	"sales_payments.sales_invoice_id>sales_invoice",
	"void_transactions.sales_invoice_id>sales_invoice",
	"refund_transactions.sales_invoice_id>sales_invoice",
	"sales_returns.sales_invoice_id>sales_invoice",
	"sales_returns.sales_invoice_line_id>sales_invoice_line",
	"sales_returns.linked_refund_id>refund_transactions",
	"adjustment_documents.original_sales_invoice_id>sales_invoice",
	"transaction_documents.invoice_id>sales_invoice",
	"transaction_documents.payment_id>sales_payments",
	"ap_purchase_order_lines.purchase_order_id>ap_purchase_orders",
	"purchase_invoice.purchase_order_id>ap_purchase_orders",
	"purchase_invoice_line.supplier_invoice_id>purchase_invoice",
	"ap_vouchers.supplier_invoice_id>purchase_invoice",
	"ap_vouchers.purchase_order_id>ap_purchase_orders",
	"ewt_return_details.invoice_id>purchase_invoice",
	"gl_journal_entry_lines.entry_id>gl_journal_entries",
	"journal_batches.journal_entry_id>gl_journal_entries",
	"journal_batch_lines.batch_id>journal_batches",
	"journal_batch_audit_events.batch_id>journal_batches",
	"looseleaf_source_documents.canonical_journal_entry_id>gl_journal_entries",
	"final_withholding_events.journal_line_id>gl_journal_entry_lines",
	"final_withholding_events.purchase_invoice_id>purchase_invoice",
	"final_withholding_remittances.journal_line_id>gl_journal_entry_lines",
	"tax_computation_records.journal_entry_id>gl_journal_entries",
	"treasury_bank_transactions.journal_entry_id>gl_journal_entries",
])

@Injectable()
export class AccountingOverrideDeleteService {
	private readonly db = createDBClient()

	async preview(input: OverrideDeleteInput, actor: OverrideDeleteActor) {
		assertOverrideInput(input)
		return this.db.transaction(
			async transaction => {
				const tx = boundedExecutor(transaction, Date.now() + 10000)
				await tx.execute(sql`SET LOCAL statement_timeout='5s'`)
				await tx.execute(sql`SET LOCAL lock_timeout='1s'`)
				await assertOverrideDeleteActor(tx, actor)
				const plan = await this.plan(tx, input, actor.companyId)
				await this.checkDatabaseDependencies(tx, plan)
				return this.response(plan)
			},
			{ isolationLevel: "repeatable read" }
		)
	}

	async execute(
		input: OverrideDeleteInput & { token: string; confirmation: string; reason: string },
		actor: OverrideDeleteActor
	) {
		assertOverrideInput(input)
		if (
			!/^[a-f0-9]{64}$/.test(input.token) ||
			input.reason.trim().length < 10 ||
			input.reason.trim().length > 2000
		)
			throw new BadRequestException(
				"Enter the confirmed record and a deletion reason of 10 to 2,000 characters."
			)
		try {
			return await this.db.transaction(async transaction => {
				const tx = boundedExecutor(transaction, Date.now() + 10000)
				await tx.execute(sql`SET LOCAL lock_timeout='3s'`)
				await tx.execute(sql`SET LOCAL statement_timeout='5s'`)
				const fresh = await assertOverrideDeleteActor(tx, actor)
				await tx.execute(
					sql`LOCK TABLE ${sql.join(
						FREEZE_TABLES.map(table => sql.identifier(table)),
						sql`, `
					)} IN SHARE ROW EXCLUSIVE MODE NOWAIT`
				)
				const plan = await this.plan(tx, input, actor.companyId)
				if (input.token !== plan.token)
					throw new ConflictException(
						"These linked records changed. Reload the deletion preview and confirm the current impact."
					)
				if (input.confirmation.trim() !== plan.reference)
					throw new BadRequestException(
						"Type the exact record reference shown in the deletion preview."
					)
				await this.lockSources(tx, plan)
				await this.checkDatabaseDependencies(tx, plan)
				const recovery = {
					version: 1,
					requested: plan.input,
					origin: plan.origin,
					reference: plan.reference,
					rows: plan.rows,
					survivingBeforeImages: plan.updates.map(update => ({
						table: update.table,
						row: update.before,
					})),
					retainedDocumentIds: plan.retainedDocuments.map(row => row.id),
				}
				// This evidence is inserted before deletion in the SAME transaction. Any
				// storage/FK/trigger/balance failure rolls back both the source and audit.
				await tx.insert(auditLogs).values({
					companyId: actor.companyId,
					userId: fresh.id,
					userName: fresh.name,
					action: "delete",
					module: "accounting-override-delete",
					entityName: "Accounting override deletion",
					entityId: `${input.kind}:${input.id}`,
					activity: `Override deleted ${plan.reference}`,
					oldValues: JSON.parse(canonicalJson(recovery)),
					newValues: {
						reason: input.reason.trim(),
						requested: plan.input,
						origin: plan.origin,
						summary: plan.summary,
						token: plan.token,
						archivedFilesRetained: true,
					},
				})
				for (const table of DELETE_TABLES) {
					const ids = plan.rows[table]!.map(row => row.id)
					if (ids.length)
						await tx.execute(sql`DELETE FROM ${sql.identifier(table)} WHERE id IN (${idsSql(ids)})`)
				}
				for (const update of plan.updates) {
					const assignments = Object.entries(update.values).map(
						([column, value]) => sql`${sql.identifier(column)}=${value}`
					)
					if (update.table !== "sales_payments") assignments.push(sql`updated_at=now()`)
					await tx.execute(
						sql`UPDATE ${sql.identifier(update.table)} SET ${sql.join(assignments, sql`, `)} WHERE id=${update.id}`
					)
				}
				await tx.execute(sql`SELECT 1`) // Check the total budget after the final mutation.
				return { deleted: true as const, reference: plan.reference, summary: plan.summary }
			})
		} catch (error) {
			const code =
				(error as { code?: string; cause?: { code?: string } })?.code ??
				(error as { cause?: { code?: string } })?.cause?.code
			if (["55P03", "40P01", "40001", "57014"].includes(code ?? ""))
				throw new ConflictException(
					"Accounting records are being changed. Retry the preview after the other operation completes."
				)
			if (["23503", "23514"].includes(code ?? ""))
				throw new ConflictException(
					"A linked record prevents this deletion. Reload and reconcile the dependent evidence; no records were removed."
				)
			throw error
		}
	}

	private response(plan: OverrideDeletePlan) {
		return {
			...plan.input,
			reference: plan.reference,
			companyId: plan.companyId,
			companyName: plan.companyName,
			token: plan.token,
			summary: plan.summary,
			warnings: plan.warnings,
		}
	}
	private async plan(db: Executor, input: OverrideDeleteInput, companyId: string) {
		const [company] = results<{ legal_name: string; trade_name: string }>(
			await db.execute(sql`SELECT legal_name,trade_name FROM companies WHERE id=${companyId}`)
		)
		if (!company) throw new ConflictException("The current company workspace is unavailable.")
		const data: OverrideData = {}
		const started = Date.now()
		let totalRows = 0,
			totalBytes = 0
		for (const table of LOAD_TABLES) {
			if (Date.now() - started > 8000)
				throw new ConflictException(
					"The deletion scan exceeded its short transaction budget. Reconcile or split the records and retry."
				)
			const parent = CHILD_PARENTS[table]
			const scope = parent
				? sql`EXISTS(SELECT 1 FROM ${sql.identifier(parent[0])} p WHERE p.id=t.${sql.identifier(parent[1])} AND p.company_id=${companyId})`
				: sql`t.company_id=${companyId}`
			// PDF payloads stay in their immutable archive; do not copy bytea into
			// preview memory, tokens or audit JSON. The retained identities suffice.
			const fields: SQL =
				table === "transaction_documents"
					? sql`t.id,t.company_id,t.invoice_id,t.payment_id,t.kind,t.storage_key,t.snapshot`
					: sql`t.*`
			const limit = Math.min(10001, 20001 - totalRows)
			const [size] = results<{ count: number; bytes: string }>(
				await db.execute(
					sql`SELECT count(*)::int AS count,coalesce(sum(octet_length(to_jsonb(bounded)::text)),0)::bigint::text AS bytes FROM (SELECT ${fields} FROM ${sql.identifier(table)} t WHERE ${scope} ORDER BY t.id LIMIT ${limit}) bounded`
				)
			)
			totalRows += Number(size?.count ?? 0)
			totalBytes += Number(size?.bytes ?? 0)
			if (Number(size?.count ?? 0) > 10000 || totalRows > 20000 || totalBytes > 8 * 1024 * 1024)
				throw new ConflictException(
					"This company exceeds the bounded deletion scan. Reconcile or split its records before using override delete."
				)

			const rows = results<OverrideRow>(
				await db.execute(
					sql`SELECT ${fields} FROM ${sql.identifier(table)} t WHERE ${scope} ORDER BY t.id LIMIT ${limit}`
				)
			)
			if (rows.length > 10000)
				throw new ConflictException(
					"This company exceeds the bounded deletion scan. Reconcile or split the records before using override delete."
				)
			data[table] = rows
		}
		return planOverrideDeletion(
			input,
			data,
			companyId,
			company.legal_name || company.trade_name || "Company workspace"
		)
	}
	private async lockSources(db: Executor, plan: OverrideDeletePlan) {
		const keys = new Set<string>()
		for (const row of plan.rows.gl_journal_entry_lines!)
			keys.add(`2307:${plan.companyId}:line:${row.id}`)
		for (const [table, direction] of [
			["sales_invoice", "sales"],
			["purchase_invoice", "purchases"],
		])
			for (const row of plan.rows[table!]!)
				keys.add(`2307:${plan.companyId}:${direction}:invoice:${row.id}`)
		for (const key of [...keys].sort())
			await db.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key},0))`)
		await db.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${plan.companyId}))`)
		for (const table of [
			"sales_invoice",
			"purchase_invoice",
			"ap_purchase_orders",
			"sales_payments",
			"ap_vouchers",
			"gl_journal_entries",
			"looseleaf_source_documents",
		]) {
			const ids = [
				...new Set([
					...(plan.rows[table] ?? []).map(row => row.id),
					...plan.updates.filter(row => row.table === table).map(row => row.id),
				]),
			].sort((a, b) => a - b)
			if (ids.length)
				await db.execute(
					sql`SELECT id FROM ${sql.identifier(table)} WHERE id IN (${idsSql(ids)}) ORDER BY id FOR UPDATE`
				)
		}
	}
	private async checkDatabaseDependencies(db: Executor, plan: OverrideDeletePlan) {
		// Canonical/reversal links predate the FK migration. Check their actual
		// dependents across every tenant, just as for physical foreign keys.
		const logical: [string, string, string][] = [
			["sales_invoice", "canonical_journal_entry_id", "gl_journal_entries"],
			["sales_payments", "canonical_journal_entry_id", "gl_journal_entries"],
			["sales_payments", "reversal_journal_entry_id", "gl_journal_entries"],
			["sales_discounts", "canonical_journal_entry_id", "gl_journal_entries"],
			["purchase_invoice", "journal_entry_id", "gl_journal_entries"],
			["purchase_invoice", "reversal_journal_entry_id", "gl_journal_entries"],
			["ap_vouchers", "payment_journal_entry_id", "gl_journal_entries"],
			["ap_vouchers", "reversal_journal_entry_id", "gl_journal_entries"],
			["ap_vouchers", "voucher_journal_entry_id", "gl_journal_entries"],
			["void_transactions", "reversal_journal_entry_id", "gl_journal_entries"],
			["void_transactions", "original_journal_entry_id", "gl_journal_entries"],
			["sales_returns", "reversal_journal_entry_id", "gl_journal_entries"],
			["sales_returns", "original_journal_entry_id", "gl_journal_entries"],
			["adjustment_documents", "canonical_journal_entry_id", "gl_journal_entries"],
			["sales_discounts", "reversal_of_id", "sales_discounts"],
			["bir_report_lines", "source_book_record_id", "looseleaf_source_documents"],
			["ap_vouchers", "supplier_invoice_id", "purchase_invoice"],
			["ap_vouchers", "purchase_order_id", "ap_purchase_orders"],
			["purchase_invoice", "purchase_order_id", "ap_purchase_orders"],
			["refund_transactions", "reversal_journal_entry_id", "gl_journal_entries"],
			["gl_journal_entries", "reversed_entry_id", "gl_journal_entries"],
			["looseleaf_source_documents", "reversal_of_id", "looseleaf_source_documents"],
		]
		for (const [child, column, parent] of logical) {
			const ids = plan.rows[parent]!.map(row => row.id)
			if (!ids.length) continue
			const dependents = results<{ id: number }>(
				await db.execute(
					sql`SELECT id FROM ${sql.identifier(child)} WHERE ${sql.identifier(column)} IN (${idsSql(ids)}) ORDER BY id LIMIT 5001`
				)
			)
			if (
				dependents.length > 5000 ||
				dependents.some(
					row =>
						!(plan.rows[child] ?? []).some(selected => selected.id === row.id) &&
						!plan.updates.some(
							update =>
								update.table === child &&
								update.id === row.id &&
								Object.hasOwn(update.values, column) &&
								update.values[column] === null
						)
				)
			)
				throw new ConflictException(
					"A linked journal or reversal outside the confirmed deletion graph references this source. Reconcile the shared ownership first."
				)
		}

		const matches = (expression: SQL, rows: OverrideRow[]) =>
			rows.length
				? sql`${expression} IN (${sql.join(
						rows.map(row => sql`${String(row.id)}`),
						sql`, `
					)})`
				: sql`false`
		const sale = (expression: SQL) => matches(expression, plan.rows.sales_invoice!)
		const purchase = (expression: SQL) => matches(expression, plan.rows.purchase_invoice!)
		const line = (expression: SQL) => matches(expression, plan.rows.gl_journal_entry_lines!)
		const direction = sql`f.form_data->>'direction'`
		const claims = results<{ id: number }>(
			await db.execute(sql`
         SELECT f.id FROM bir_form_records f
         WHERE f.form_type='2307' AND f.status IS DISTINCT FROM 'voided' AND (
          EXISTS (SELECT 1 FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(f.form_data->'sourceIds')='array' THEN f.form_data->'sourceIds' ELSE '[]'::jsonb END) s(id) WHERE
            (${direction} IS DISTINCT FROM 'purchases' AND ${sale(sql`s.id`)}) OR (${direction} IS DISTINCT FROM 'sales' AND ${purchase(sql`s.id`)}))
          OR EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(f.form_data->'bookAllocations')='array' THEN f.form_data->'bookAllocations' ELSE '[]'::jsonb END) a(value) WHERE
            ${line(sql`a.value->>'journalLineId'`)} OR (${direction} IS DISTINCT FROM 'purchases' AND ${sale(sql`a.value->>'sourceId'`)}) OR (${direction} IS DISTINCT FROM 'sales' AND ${purchase(sql`a.value->>'sourceId'`)}))
         ) LIMIT 1
        `)
		)
		if (claims.length)
			throw new ConflictException(
				"An active Form 2307 certificate claims this source or withholding line. Review or void its allocation before deleting."
			)

		// Generated rows can point at a source by a typed provenance tuple,
		// without an FK or a back-pointer on that source. Reject any row not
		// included by the company-scoped planner rather than orphaning it.
		const sources: [string, string, string[], string?][] = [
			["sales_invoice", "sales-invoice", ["sales_invoice"]],
			["sales_payments", "payments", ["sales_payment", "sales_payment_refund"]],
			[
				"purchase_invoice",
				"accounts-payable",
				["ap_supplier_invoice", "ap_supplier_invoice_reversal"],
				"purchases_book",
			],
			[
				"ap_vouchers",
				"accounts-payable",
				["ap_voucher_payment", "ap_voucher_reversal"],
				"cash_disbursements",
			],
			["sales_discounts", "discounts", []],
			["sales_returns", "sales-returns", []],
			["refund_transactions", "refund-transactions", []],
			["void_transactions", "void-transactions", []],
		]
		for (const [source, module, , bookKind] of sources) {
			const ids = plan.rows[source]!.map(row => String(row.id))
			if (!ids.length) continue
			const values = sql.join(
				ids.map(id => sql`${id}`),
				sql`, `
			)
			for (const artifact of [
				"gl_journal_entries",
				"journal_batches",
				"looseleaf_source_documents",
			]) {
				// Unknown/missing types are potential claims and must fail
				// closed, not disappear under a positive type allowlist.
				// AP IDs overlap across invoice/voucher roots: exclude only
				// the other root's explicitly known type/kind.
				const otherTypes =
					module === "accounts-payable"
						? source === "purchase_invoice"
							? ["ap_voucher_payment", "ap_voucher_reversal"]
							: ["ap_supplier_invoice", "ap_supplier_invoice_reversal"]
						: []
				const type =
					artifact === "looseleaf_source_documents"
						? bookKind
							? sql`AND journal_kind IS DISTINCT FROM ${bookKind === "purchases_book" ? "cash_disbursements" : "purchases_book"}`
							: sql``
						: otherTypes.length
							? sql`AND (source_document_type IS NULL OR source_document_type NOT IN (${sql.join(
									otherTypes.map(value => sql`${value}`),
									sql`, `
								)}))`
							: sql``

				const column = artifact === "gl_journal_entries" ? "source_document_id" : "source_record_id"
				const aliases =
					artifact === "looseleaf_source_documents" && module === "accounts-payable"
						? sql`source_module IN ('accounts-payable','accounts-payable-reversal')`
						: sql`source_module=${module}`
				const dependents = results<{ id: number }>(
					await db.execute(
						sql`SELECT id FROM ${sql.identifier(artifact)} WHERE ${aliases} AND ${sql.identifier(column)}::text IN (${values}) ${type} ORDER BY id LIMIT 5001`
					)
				)
				if (
					dependents.length > 5000 ||
					dependents.some(row => !plan.rows[artifact]!.some(selected => selected.id === row.id))
				)
					throw new ConflictException(
						"Generated accounting outside the confirmed deletion graph references this source. Reconcile its company and provenance first."
					)
			}
		}

		if (plan.retainedDocuments.length) await requireOverrideDeleteRetentionSchema(db)
		const tables = DELETE_TABLES.filter(table => plan.rows[table]!.length)
		const foreign = results<{
			child: string
			childSchema: string
			parent: string
			columns: string[]
			parentColumns: string[]
		}>(
			await db.execute(sql`
            SELECT child.relname AS child,ns.nspname AS "childSchema",parent.relname AS parent,
             ARRAY(SELECT a.attname::text FROM unnest(c.conkey) WITH ORDINALITY k(num,pos) JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.num ORDER BY k.pos) AS columns,
             ARRAY(SELECT a.attname::text FROM unnest(c.confkey) WITH ORDINALITY k(num,pos) JOIN pg_attribute a ON a.attrelid=c.confrelid AND a.attnum=k.num ORDER BY k.pos) AS "parentColumns"
            FROM pg_constraint c JOIN pg_class child ON child.oid=c.conrelid JOIN pg_namespace ns ON ns.oid=child.relnamespace
            JOIN pg_class parent ON parent.oid=c.confrelid JOIN pg_namespace pn ON pn.oid=parent.relnamespace
            WHERE c.contype='f' AND pn.nspname='public' AND parent.relname IN (${sql.join(
							tables.map(table => sql`${table}`),
							sql`, `
						)})
        `)
		)
		for (const relation of foreign) {
			if (
				relation.childSchema !== "public" ||
				relation.columns.length !== 1 ||
				relation.parentColumns.length !== 1 ||
				relation.parentColumns[0] !== "id" ||
				!EXPECTED_FOREIGN_KEYS.has(`${relation.child}.${relation.columns[0]}>${relation.parent}`)
			)
				throw new ConflictException(
					"An unsupported database relation references these records. Review its dependency before deleting."
				)
			const parentIds = plan.rows[relation.parent]!.map(row => row.id)
			// Deliberately NO company predicate: malformed foreign children in
			// known tables must never cascade or detach outside the audit graph.
			const children = results<{ id: number }>(
				await db.execute(
					sql`SELECT id FROM ${sql.identifier(relation.child)} WHERE ${sql.identifier(relation.columns[0]!)} IN (${idsSql(parentIds)}) ORDER BY id LIMIT 5001`
				)
			)
			if (
				children.length > 5000 ||
				children.some(child => !(plan.rows[relation.child] ?? []).some(row => row.id === child.id))
			)
				throw new ConflictException(
					"A dependent record outside the confirmed deletion graph references this source. Reconcile its ownership and links first."
				)
		}
		const updateTables = [...new Set([...tables, ...plan.updates.map(update => update.table)])]
		const triggers = results<{ name: string }>(
			await db.execute(sql`
            SELECT t.tgname AS name FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace ns ON ns.oid=c.relnamespace
            WHERE NOT t.tgisinternal AND t.tgenabled<>'D' AND ns.nspname='public' AND (
             ((t.tgtype::int & 8)=8 AND c.relname IN (${sql.join(
								tables.map(table => sql`${table}`),
								sql`, `
							)}))
             OR ((t.tgtype::int & 16)=16 AND ${
								updateTables.length
									? sql`c.relname IN (${sql.join(
											updateTables.map(table => sql`${table}`),
											sql`, `
										)})`
									: sql`false`
							}))
        `)
		)
		if (triggers.length)
			throw new ConflictException(
				"A custom deletion or balance-update trigger protects these records. Review that extension before using override delete."
			)
	}
}
