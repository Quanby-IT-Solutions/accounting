import { and, eq, gte, lt, or, sql, type SQL, type SQLWrapper } from "drizzle-orm"

import {
	auditLogs,
	customers,
	glJournalEntries,
	invoiceDeliveryEvents,
	refundTransactions,
	salesInvoices,
	salesPayments,
	salesReturns,
	transactionDocuments,
	voidTransactions,
} from "@repo/db/schema"

import type { V1Inputs } from "@/config/contract-types"

import { PREFERRED_REFERENCE_KEYS, PROTECTED_KEY, REFERENCE_KEY } from "./accounting-audit-format"

type ListInput = V1Inputs["accountingAudit"]["export"]
type InvoiceFilter = Pick<ListInput, "buyer" | "invoiceNo" | "tin">
type AuditSearchField = NonNullable<ListInput["queryField"]>
type AuditColumnField = Exclude<AuditSearchField, "invoiceNo" | "buyer" | "tin">
export type AuditSearchColumns<T> = Record<AuditColumnField, readonly T[]>

/** Search literals, including a literal % or _ in a name or number. */
export function invoiceFilterCondition(input: InvoiceFilter) {
	const buyer = sql`coalesce(nullif(btrim(${salesInvoices.sourceCustomerName}), ''), ${customers.name}, '')`
	const tin = sql`coalesce(nullif(btrim(${salesInvoices.sourceCustomerTin}), ''), ${customers.tin}, '')`
	const number = sql`coalesce(nullif(btrim(${salesInvoices.invoiceNo}), ''), ${salesInvoices.receiptNo})`
	return and(
		input.buyer ? sql`strpos(lower(${buyer}), lower(${input.buyer})) > 0` : undefined,
		input.invoiceNo
			? sql`${number} not like 'DRAFT-%' and lower(${number}) = lower(${input.invoiceNo})`
			: undefined,
		input.tin
			? sql`regexp_replace(${tin}, '[^0-9]', '', 'g') = ${input.tin.replaceAll(/\D/g, "")}`
			: undefined
	)
}

/** Recorded invoices and linked records use the same invoice as their derived events. */
export function recordedInvoiceFilter(invoiceCondition: SQL) {
	return sql`exists (
		select 1 from ${salesInvoices}
		left join ${customers} on ${auditCustomerJoin}
		where ${invoiceCondition} and ${invoiceAuditLink(
			auditLogs.entityName,
			auditLogs.entityId,
			auditLogs.companyId,
			sql`${auditLogs.newValues}->>'invoiceId'`
		)}
	)`
}

/** Join an audit entity to its actual invoice even when its evidence has no invoice number. */
export function invoiceAuditLink(
	entityName: SQLWrapper,
	entityId: SQLWrapper,
	companyId: SQLWrapper,
	documentInvoiceId: SQLWrapper
) {
	return sql`(${salesInvoices.id} = case ${entityName}
			when 'sales_invoice' then ${auditInteger(entityId)}
			when 'transaction_documents' then coalesce(
				(select ${transactionDocuments.invoiceId} from ${transactionDocuments}
				 where ${transactionDocuments.companyId} = ${companyId}
				 and ${transactionDocuments.id}::text = ${entityId}),
				${auditInteger(documentInvoiceId)}
			)
			when 'invoice_delivery_events' then (
				select ${invoiceDeliveryEvents.salesInvoiceId} from ${invoiceDeliveryEvents}
				where ${invoiceDeliveryEvents.companyId} = ${companyId}
				and ${invoiceDeliveryEvents.id} = ${auditInteger(entityId)}
			)
			when 'sales_payment' then (${invoiceIdOf(salesPayments, entityId)})
			when 'sales_return' then (${invoiceIdOf(salesReturns, entityId)})
			when 'void_transaction' then (${invoiceIdOf(voidTransactions, entityId)})
			when 'refund_transaction' then (${invoiceIdOf(refundTransactions, entityId)})
			when 'gl_journal_entries' then (
				select ${directJournalInvoice()} from ${glJournalEntries}
				where ${glJournalEntries.id} = ${auditInteger(entityId)}
					and ${glJournalEntries.companyId} = ${companyId}
			)
		end or (${entityName} = 'gl_journal_entries'
			and ${salesInvoices.canonicalJournalEntryId} = ${auditInteger(entityId)}))`
}

export function invoiceJournalFilter(invoiceCondition: SQL) {
	return sql`exists (select 1 from ${salesInvoices}
		left join ${customers} on ${auditCustomerJoin}
		where ${invoiceCondition} and (${salesInvoices.canonicalJournalEntryId} = ${glJournalEntries.id}
			or ${salesInvoices.id} = ${directJournalInvoice()}))`
}

function directJournalInvoice() {
	return sql`case
		when ${glJournalEntries.sourceDocumentType} = 'sales_invoice'
			then ${auditInteger(glJournalEntries.sourceDocumentId)}
		when ${glJournalEntries.sourceDocumentType} in ('sales_payment', 'sales_payment_refund')
			then (${invoiceIdOf(salesPayments, glJournalEntries.sourceDocumentId)})
		end`
}

/** Equality on the integer key preserves index lookups. Audit IDs may be UUIDs or non-IDs. */
function auditInteger(value: SQLWrapper) {
	return sql`case when (${value}) ~ '^[1-9][0-9]{0,9}$'
		then case when (${value})::bigint <= 2147483647 then (${value})::integer end
	end`
}

function invoiceIdOf(
	table:
		| typeof salesPayments
		| typeof salesReturns
		| typeof voidTransactions
		| typeof refundTransactions,
	id: SQLWrapper
) {
	return sql`select ${table.salesInvoiceId} from ${table} where ${table.id} = ${auditInteger(id)}`
}

export const auditInvoiceNumber = sql`case when ${salesInvoices.status} = 'draft'
	and ${salesInvoices.recordOrigin} <> 'historical'
	and ${salesInvoices.transactionNo} not like 'OFFLINE-ISSUE-%'
	then null else coalesce(nullif(btrim(${salesInvoices.invoiceNo}), ''),
		case when ${salesInvoices.receiptNo} not like 'DRAFT-%' then nullif(btrim(${salesInvoices.receiptNo}), '') end) end`

/** The first issued archive keeps the buyer as it was when the invoice was posted. */
function issuedBuyerField(key: "customerName" | "customerTin") {
	return sql`(select btrim(${transactionDocuments.snapshot}->'receipt'->>${key})
		from ${transactionDocuments}
		where ${transactionDocuments.invoiceId} = ${salesInvoices.id}
			and ${transactionDocuments.companyId} = ${salesInvoices.companyId}
			and ${transactionDocuments.kind} = 'invoice'
			and ${transactionDocuments.event} = 'invoice_posted'
		order by ${transactionDocuments.createdAt}, ${transactionDocuments.id} limit 1)`
}

export const auditBuyerName = sql`nullif(coalesce(nullif(btrim(${salesInvoices.sourceCustomerName}), ''),
	${issuedBuyerField("customerName")}, btrim(${customers.name})), '')`
const auditBuyerTin = sql`nullif(coalesce(nullif(btrim(${salesInvoices.sourceCustomerTin}), ''),
	${issuedBuyerField("customerTin")}, btrim(${customers.tin})), '')`

export const maskedAuditBuyerTin = sql`case when ${auditBuyerTin} is not null then '••••••' end`

/** Match a literal substring, without interpreting characters as SQL wildcards. */
export function matchesAuditText(query: string, ...values: (string | SQLWrapper)[]) {
	return or(...values.map(value => sql`strpos(lower(${value}::text), lower(${query})) > 0`))
}

export function searchedAuditColumns<T>(
	columns: AuditSearchColumns<T>,
	field: AuditSearchField | undefined
): readonly T[] {
	if (!field) return Object.values(columns).flat()
	if (field === "invoiceNo" || field === "buyer" || field === "tin") return []
	return columns[field]
}

/** Match the same safe reference the table renders, rather than searching every audit value. */
export const auditReferenceValue = sql`(
	select entry.value #>> '{}'
	from (values (0, ${auditLogs.newValues}), (1, ${auditLogs.oldValues})) as audit(source, payload)
	cross join lateral jsonb_each(case jsonb_typeof(audit.payload)
		when 'object' then audit.payload else '{}'::jsonb end) with ordinality entry(key, value, position)
	cross join lateral (select array_position(
		array[${sql.join(
			PREFERRED_REFERENCE_KEYS.map(key => sql`${key}`),
			sql`, `
		)}]::text[], entry.key
	) as rank) preferred
	where jsonb_typeof(entry.value) in ('string', 'number')
		and nullif(btrim(entry.value #>> '{}'), '') is not null
		and (preferred.rank is not null or (entry.key ~* ${REFERENCE_KEY.source}
			and entry.key !~* ${PROTECTED_KEY.source.replaceAll("\\b", "\\y")}))
	order by preferred.rank is null, audit.source, coalesce(preferred.rank, entry.position)
	limit 1
)`

export function invoiceAuditQuery(query: string, field?: AuditSearchField) {
	const tin = /^\d[\d\s-]*$/.test(query) ? query.replace(/\D/g, "") : null
	const tinMatch = tin
		? sql`regexp_replace(${auditBuyerTin}, '[^0-9]', '', 'g') = ${tin}`
		: undefined
	if (field === "invoiceNo") return matchesAuditText(query, auditInvoiceNumber)
	if (field === "buyer") return matchesAuditText(query, auditBuyerName)
	if (field === "tin") return tinMatch ?? sql`false`
	if (field) return undefined
	return or(
		matchesAuditText(query, auditInvoiceNumber, auditBuyerName, salesInvoices.sourceReference),
		tinMatch
	)!
}

export const auditCustomerJoin = and(
	eq(salesInvoices.customerId, customers.id),
	eq(salesInvoices.companyId, customers.companyId)
)

export function manilaAuditRange(input: Pick<ListInput, "dateFrom" | "dateTo">) {
	return {
		from: input.dateFrom ? new Date(`${input.dateFrom}T00:00:00+08:00`) : undefined,
		toExclusive: input.dateTo
			? new Date(new Date(`${input.dateTo}T00:00:00+08:00`).getTime() + 86_400_000)
			: undefined,
	}
}

export function auditDateCondition(
	{ from, toExclusive }: ReturnType<typeof manilaAuditRange>,
	column: SQLWrapper,
	second?: SQLWrapper
) {
	if (!from && !toExclusive) return undefined
	const bound = (date: typeof column) =>
		and(from ? gte(date, from) : undefined, toExclusive ? lt(date, toExclusive) : undefined)
	return second ? or(bound(column), bound(second)) : bound(column)
}

export function auditFilterEvidence(input: V1Inputs["accountingAudit"]["export"]) {
	const { tin, buyer, query, ...other } = input
	return {
		...Object.fromEntries(
			Object.entries(other).filter(([, value]) => value !== undefined && value !== "")
		),
		...(buyer ? { buyer: "[masked]" } : {}),
		...(tin ? { tin: "[masked]" } : {}),
		...(query ? { query: "[masked]" } : {}),
	}
}
