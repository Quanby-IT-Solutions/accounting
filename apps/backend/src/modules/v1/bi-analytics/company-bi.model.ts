import { BadRequestException } from "@nestjs/common"
import { sql, type SQL } from "drizzle-orm"

import {
	CompanyBiFiltersSchema,
	type CompanyBiDatasetKey,
	type CompanyBiFilters,
} from "@repo/contracts/company-bi"

const DAY_MS = 86_400_000
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000

/** All persisted accounting timestamps are UTC; UI ranges are Philippine dates. */
export function companyBiRange(input: CompanyBiFilters) {
	const parsed = CompanyBiFiltersSchema.safeParse(input)
	if (!parsed.success) throw new BadRequestException("Choose a valid date range and grouping.")
	const filters = parsed.data
	const fromDay = Date.parse(`${filters.dateFrom}T00:00:00.000Z`)
	const toDay = Date.parse(`${filters.dateTo}T00:00:00.000Z`)
	const days = Math.round((toDay - fromDay) / DAY_MS) + 1
	if (filters.granularity === "day" && days > 2000)
		throw new BadRequestException("Use weekly or monthly grouping for ranges over 2,000 days.")
	if (days > 36600) throw new BadRequestException("Choose a date range shorter than 100 years.")
	return {
		filters,
		from: new Date(fromDay - MANILA_OFFSET_MS).toISOString(),
		to: new Date(toDay + DAY_MS - MANILA_OFFSET_MS).toISOString(),
		previousFrom: new Date(fromDay - days * DAY_MS - MANILA_OFFSET_MS).toISOString(),
		days,
	}
}

export function companyBiSeries(dataset: CompanyBiDatasetKey, requested?: string) {
	const allowed =
		dataset === "profitability-trend"
			? ["revenue", "expenses", "profit"]
			: dataset === "collections-trend"
				? ["collections"]
				: ["value"]
	const fallback = dataset === "profitability-trend" ? "profit" : allowed[0]!
	if (requested !== undefined && !allowed.includes(requested))
		throw new BadRequestException("This series is not part of the selected dataset.")
	return requested ?? fallback
}

export function companyBiLedgerCte(companyId: string, input: CompanyBiFilters, asOf: string): SQL {
	const { filters, from, to, previousFrom } = companyBiRange(input)
	return sql`
		WITH p AS (
			SELECT ${from}::timestamptz AT TIME ZONE 'UTC' AS period_from,
				${to}::timestamptz AT TIME ZONE 'UTC' AS period_to,
				${previousFrom}::timestamptz AT TIME ZONE 'UTC' AS previous_from,
				${asOf}::timestamptz AT TIME ZONE 'UTC' AS as_of
		), owned_accounts AS (
			SELECT id, account_code, account_name, account_type, normal_balance, is_active, is_posting_account
			FROM chart_of_accounts WHERE company_id = ${companyId}
		), account_availability AS (
			SELECT COALESCE(bool_or(account_type IN ('income', 'contra_income')), false) AS income,
				COALESCE(bool_or(account_type = 'expense'), false) AS expense,
				COALESCE(bool_or(account_code = '1100'), false) AS receivables,
				COALESCE(bool_or(account_code IN ('2000', '2110')), false) AS payables
			FROM owned_accounts
		), ledger AS MATERIALIZED (
			SELECT e.id AS entry_id, l.id AS line_id, e.entry_date,
				e.reference_no, e.description, l.remarks,
				f.account_code, a.id AS company_account_id, a.account_name, a.account_type,
				l.debit_amount, l.credit_amount,
				CASE WHEN a.normal_balance = 'credit' THEN l.credit_amount - l.debit_amount
					ELSE l.debit_amount - l.credit_amount END AS account_movement,
				c.id AS customer_id, COALESCE(c.name, 'Unassigned') AS customer_name,
				b.id AS branch_id, COALESCE(b.name, 'Unassigned') AS branch_name,
				COALESCE(c.name, s.name) AS party,
				(a.account_code IS NULL) AS unmapped,
				(l.debit_amount::text IN ('NaN', 'Infinity', '-Infinity') OR
				 l.credit_amount::text IN ('NaN', 'Infinity', '-Infinity')) AS invalid_amount,
				CASE WHEN a.account_type IN ('income', 'contra_income')
					THEN l.credit_amount - l.debit_amount ELSE 0::numeric END AS revenue,
				CASE WHEN a.account_type = 'expense'
					THEN l.debit_amount - l.credit_amount ELSE 0::numeric END AS expenses,
				CASE WHEN f.account_code = '1100'
					THEN l.debit_amount - l.credit_amount ELSE 0::numeric END AS receivables,
				CASE WHEN f.account_code IN ('2000', '2110')
					THEN l.credit_amount - l.debit_amount ELSE 0::numeric END AS payables,
				date_trunc(${filters.granularity}, e.entry_date AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Manila')::date AS bucket
			FROM gl_journal_entries e
			JOIN gl_journal_entry_lines l ON l.entry_id = e.id
			LEFT JOIN finance_chart_accounts f ON f.id = l.account_id
			LEFT JOIN owned_accounts a ON a.account_code = f.account_code
			LEFT JOIN customers c ON c.id = e.customer_id AND c.company_id = ${companyId}
			LEFT JOIN suppliers s ON s.id = e.supplier_id AND s.company_id = ${companyId}
			LEFT JOIN branches b ON b.id = e.branch_id AND b.company_id = ${companyId}
			CROSS JOIN p
			WHERE e.company_id = ${companyId} AND e.status IN ('Posted', 'Reversed')
				AND e.entry_date < GREATEST(p.period_to, p.as_of + interval '1 microsecond')
				AND ${filters.branchId === undefined ? sql`true` : sql`e.branch_id = ${filters.branchId}`}
		)
	`
}

export function companyBiCollectionCte(companyId: string, input: CompanyBiFilters): SQL {
	const { filters, from, to, previousFrom } = companyBiRange(input)
	return sql`
		WITH p AS (
			SELECT ${from}::timestamptz AT TIME ZONE 'UTC' AS period_from,
				${to}::timestamptz AT TIME ZONE 'UTC' AS period_to,
				${previousFrom}::timestamptz AT TIME ZONE 'UTC' AS previous_from
		), receipts AS MATERIALIZED (
			SELECT pay.id, pay.received_at, pay.amount, pay.status,
				COALESCE(pay.reference_no, i.invoice_no, i.receipt_no, i.transaction_no) AS reference,
				COALESCE(c.name, 'Unassigned') AS party,
				pay.payment_method, i.id AS invoice_id,
				date_trunc(${filters.granularity}, pay.received_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Manila')::date AS bucket,
				(pay.amount::text IN ('NaN', 'Infinity', '-Infinity')) AS invalid_amount
			FROM sales_payments pay
			JOIN sales_invoice i ON i.id = pay.sales_invoice_id AND i.company_id = ${companyId}
			LEFT JOIN customers c ON c.id = i.customer_id AND c.company_id = ${companyId}
			CROSS JOIN p
			WHERE pay.status IN ('posted', 'refund')
				AND pay.received_at >= p.previous_from AND pay.received_at < p.period_to
				AND ${filters.branchId === undefined ? sql`true` : sql`i.branch_id = ${filters.branchId}`}
		)
	`
}

export function companyBiLedgerAggregateSql(
	companyId: string,
	filters: CompanyBiFilters,
	asOf: string
) {
	return sql`${companyBiLedgerCte(companyId, filters, asOf)},
		period_rows AS (SELECT ledger.* FROM ledger, p WHERE entry_date >= p.period_from AND entry_date < p.period_to),
		totals AS (
			SELECT
				COALESCE(sum(revenue) FILTER (WHERE entry_date >= p.period_from AND entry_date < p.period_to), 0) AS revenue,
				COALESCE(sum(expenses) FILTER (WHERE entry_date >= p.period_from AND entry_date < p.period_to), 0) AS expenses,
				COALESCE(sum(revenue) FILTER (WHERE entry_date >= p.previous_from AND entry_date < p.period_from), 0) AS previous_revenue,
				COALESCE(sum(expenses) FILTER (WHERE entry_date >= p.previous_from AND entry_date < p.period_from), 0) AS previous_expenses,
				COALESCE(sum(receivables) FILTER (WHERE entry_date <= p.as_of), 0) AS receivables,
				COALESCE(sum(payables) FILTER (WHERE entry_date <= p.as_of), 0) AS payables,
				count(*) FILTER (WHERE account_type IN ('income', 'contra_income') AND entry_date >= p.period_from AND entry_date < p.period_to)::int AS revenue_count,
				count(*) FILTER (WHERE account_type = 'expense' AND entry_date >= p.period_from AND entry_date < p.period_to)::int AS expense_count,
				count(*) FILTER (WHERE account_code = '1100' AND entry_date <= p.as_of)::int AS receivable_count,
				count(*) FILTER (WHERE account_code IN ('2000', '2110') AND entry_date <= p.as_of)::int AS payable_count,
				count(*) FILTER (WHERE (unmapped OR invalid_amount) AND entry_date >= p.previous_from AND entry_date < p.period_to)::int AS period_issues,
				count(*) FILTER (WHERE (unmapped OR invalid_amount) AND entry_date <= p.as_of)::int AS current_issues
			FROM ledger CROSS JOIN p
		), summary AS (
			SELECT metric.key, jsonb_build_object('value', metric.value::text,
				'previous', metric.previous::text, 'change', (metric.value - metric.previous)::text,
				'percent', CASE WHEN metric.previous <> 0 THEN round((metric.value - metric.previous) / abs(metric.previous) * 100, 4) ELSE NULL END,
				'count', metric.count) AS value
			FROM totals t CROSS JOIN LATERAL (VALUES
				('revenue', t.revenue, t.previous_revenue, t.revenue_count),
				('expenses', t.expenses, t.previous_expenses, t.expense_count),
				('profit', t.revenue - t.expenses, t.previous_revenue - t.previous_expenses, t.revenue_count + t.expense_count),
				('receivables', t.receivables, 0::numeric, t.receivable_count),
				('payables', t.payables, 0::numeric, t.payable_count)
			) metric(key, value, previous, count)
		), buckets AS (
			SELECT generate_series(date_trunc(${filters.granularity}, ${filters.dateFrom}::date::timestamp),
				date_trunc(${filters.granularity}, ${filters.dateTo}::date::timestamp),
				${filters.granularity === "day" ? "1 day" : filters.granularity === "week" ? "1 week" : "1 month"}::interval)::date AS bucket
		), trends AS (
			SELECT buckets.bucket, COALESCE(sum(r.revenue), 0) AS revenue, COALESCE(sum(r.expenses), 0) AS expenses
			FROM buckets LEFT JOIN period_rows r ON r.bucket = buckets.bucket GROUP BY buckets.bucket
		), by_account AS (
			SELECT 'account:' || account_code AS key, account_name AS label, sum(expenses) AS value
			FROM period_rows WHERE account_type = 'expense' GROUP BY account_code, account_name
		), by_customer AS (
			SELECT COALESCE('customer:' || customer_id::text, 'unassigned') AS key,
				customer_name AS label, sum(revenue) AS value
			FROM period_rows WHERE account_type IN ('income', 'contra_income') GROUP BY customer_id, customer_name
		), by_branch AS (
			SELECT COALESCE('branch:' || branch_id::text, 'unassigned') AS key,
				branch_name AS label, sum(revenue) AS value
			FROM period_rows WHERE account_type IN ('income', 'contra_income') GROUP BY branch_id, branch_name
		)
		SELECT jsonb_build_object(
			'availability', (SELECT to_jsonb(account_availability) FROM account_availability),
			'periodIssues', (SELECT period_issues FROM totals), 'currentIssues', (SELECT current_issues FROM totals),
			'summary', (SELECT jsonb_object_agg(key, value) FROM summary),
			'trend', (SELECT COALESCE(jsonb_agg(jsonb_build_object('key', bucket::text, 'label', bucket::text,
				'values', jsonb_build_object('revenue', revenue::text, 'expenses', expenses::text, 'profit', (revenue - expenses)::text)) ORDER BY bucket), '[]'::jsonb) FROM trends),
			'accounts', (SELECT COALESCE(jsonb_agg(jsonb_build_object('key', key, 'label', label, 'values', jsonb_build_object('value', value::text)) ORDER BY value DESC, key), '[]'::jsonb) FROM by_account),
			'customers', (SELECT COALESCE(jsonb_agg(jsonb_build_object('key', key, 'label', label, 'values', jsonb_build_object('value', value::text)) ORDER BY value DESC, key), '[]'::jsonb) FROM by_customer),
			'branches', (SELECT COALESCE(jsonb_agg(jsonb_build_object('key', key, 'label', label, 'values', jsonb_build_object('value', value::text)) ORDER BY value DESC, key), '[]'::jsonb) FROM by_branch)
		) AS payload
	`
}

export function companyBiCollectionAggregateSql(companyId: string, filters: CompanyBiFilters) {
	return sql`${companyBiCollectionCte(companyId, filters)}, totals AS (
			SELECT COALESCE(sum(amount) FILTER (WHERE received_at >= p.period_from), 0) AS value,
				COALESCE(sum(amount) FILTER (WHERE received_at < p.period_from), 0) AS previous,
				count(*) FILTER (WHERE received_at >= p.period_from)::int AS count,
				count(*) FILTER (WHERE invalid_amount)::int AS issues FROM receipts CROSS JOIN p
		), buckets AS (
			SELECT generate_series(date_trunc(${filters.granularity}, ${filters.dateFrom}::date::timestamp),
				date_trunc(${filters.granularity}, ${filters.dateTo}::date::timestamp),
				${filters.granularity === "day" ? "1 day" : filters.granularity === "week" ? "1 week" : "1 month"}::interval)::date AS bucket
		), trends AS (
			SELECT buckets.bucket, COALESCE(sum(r.amount), 0) AS value
			FROM buckets CROSS JOIN p LEFT JOIN receipts r ON r.bucket = buckets.bucket AND r.received_at >= p.period_from
			GROUP BY buckets.bucket
		)
		SELECT jsonb_build_object('value', value::text, 'previous', previous::text, 'change', (value - previous)::text,
			'percent', CASE WHEN previous <> 0 THEN round((value - previous) / abs(previous) * 100, 4) ELSE NULL END,
			'count', count, 'issues', issues,
			'trend', (SELECT COALESCE(jsonb_agg(jsonb_build_object('key', bucket::text, 'label', bucket::text,
				'values', jsonb_build_object('collections', value::text)) ORDER BY bucket), '[]'::jsonb) FROM trends)
		) AS payload FROM totals
	`
}

/** The account catalog and amounts share the Books' posted ledger, scoped to one company. */
export function companyBiAccountAggregateSql(
	companyId: string,
	filters: CompanyBiFilters,
	asOf: string
) {
	return sql`${companyBiLedgerCte(companyId, filters, asOf)}, account_totals AS (
		SELECT a.id, a.account_code, a.account_name, a.account_type, a.normal_balance, a.is_active, a.is_posting_account,
			COALESCE(sum(l.account_movement) FILTER (WHERE l.entry_date >= p.period_from AND l.entry_date < p.period_to), 0) AS value,
			COALESCE(sum(l.account_movement) FILTER (WHERE l.entry_date >= p.previous_from AND l.entry_date < p.period_from), 0) AS previous,
			COALESCE(sum(l.account_movement) FILTER (WHERE l.entry_date < p.period_from), 0) AS opening,
			COALESCE(sum(l.account_movement), 0) AS closing,
			COALESCE(sum(l.debit_amount) FILTER (WHERE l.entry_date >= p.period_from), 0) AS debits,
			COALESCE(sum(l.credit_amount) FILTER (WHERE l.entry_date >= p.period_from), 0) AS credits,
			count(l.line_id) FILTER (WHERE l.entry_date >= p.period_from AND l.entry_date < p.period_to)::int AS count,
			count(l.line_id) FILTER (WHERE l.invalid_amount)::int AS issues
		FROM owned_accounts a CROSS JOIN p
		LEFT JOIN ledger l ON l.company_account_id = a.id AND l.entry_date < p.period_to
		GROUP BY a.id, a.account_code, a.account_name, a.account_type, a.normal_balance, a.is_active, a.is_posting_account
	), buckets AS (
		SELECT generate_series(date_trunc(${filters.granularity}, ${filters.dateFrom}::date::timestamp),
			date_trunc(${filters.granularity}, ${filters.dateTo}::date::timestamp),
			${filters.granularity === "day" ? "1 day" : filters.granularity === "week" ? "1 week" : "1 month"}::interval)::date AS bucket
	), movements AS (
		SELECT company_account_id, bucket, sum(account_movement) AS value,
			sum(debit_amount) AS debits, sum(credit_amount) AS credits
		FROM ledger CROSS JOIN p WHERE entry_date >= p.period_from AND entry_date < p.period_to
		GROUP BY company_account_id, bucket
	), trends AS (
		SELECT a.id, jsonb_agg(jsonb_build_object('key', b.bucket::text, 'label', b.bucket::text,
			'values', jsonb_build_object('value', COALESCE(m.value, 0)::text,
				'debits', COALESCE(m.debits, 0)::text, 'credits', COALESCE(m.credits, 0)::text)) ORDER BY b.bucket) AS rows
		FROM account_totals a CROSS JOIN buckets b
		LEFT JOIN movements m ON m.company_account_id = a.id AND m.bucket = b.bucket
		WHERE a.count > 0 AND a.issues = 0 GROUP BY a.id
	)
	SELECT jsonb_build_object(
		'key', 'account:' || a.id::text,
		'label', a.account_code || ' - ' || a.account_name,
		'account', jsonb_build_object('id', a.id, 'code', a.account_code, 'name', a.account_name,
			'type', a.account_type, 'normalBalance', a.normal_balance, 'active', a.is_active, 'posting', a.is_posting_account),
		'status', CASE WHEN a.issues > 0 THEN 'unavailable' WHEN a.count > 0 THEN 'ready' ELSE 'empty' END,
		'detail', CASE WHEN a.issues > 0 THEN 'This account contains invalid posted amounts. Review the General Journal.'
			ELSE 'Books / General Ledger: ' || a.account_code || ' - ' || a.account_name || '. ' ||
			CASE WHEN a.normal_balance = 'credit' THEN 'Credits less debits.' ELSE 'Debits less credits.' END ||
			' Selected-period movement, not closing balance. Includes posted reversals; excludes drafts. Direct postings only.' END,
		'current', false,
		'balances', jsonb_build_object(
			'opening', CASE WHEN a.issues > 0 OR EXISTS (SELECT 1 FROM ledger CROSS JOIN p WHERE entry_date < p.period_to AND (unmapped OR invalid_amount)) THEN NULL ELSE a.opening::text END,
			'closing', CASE WHEN a.issues > 0 OR EXISTS (SELECT 1 FROM ledger CROSS JOIN p WHERE entry_date < p.period_to AND (unmapped OR invalid_amount)) THEN NULL ELSE a.closing::text END,
			'debits', CASE WHEN a.issues > 0 THEN NULL ELSE a.debits::text END,
			'credits', CASE WHEN a.issues > 0 THEN NULL ELSE a.credits::text END),
		'series', jsonb_build_array(jsonb_build_object('key', 'value', 'label', 'Net movement')),
		'rows', CASE WHEN a.issues > 0 THEN '[]'::jsonb ELSE COALESCE(t.rows, '[]'::jsonb) END,
		'total', CASE WHEN a.issues > 0 THEN NULL ELSE a.value::text END,
		'comparison', CASE WHEN a.issues > 0 THEN NULL ELSE jsonb_build_object('previous', a.previous::text,
			'change', (a.value - a.previous)::text,
			'percent', CASE WHEN a.previous <> 0 THEN round((a.value - a.previous) / abs(a.previous) * 100, 4) ELSE NULL END) END
	) AS payload FROM account_totals a LEFT JOIN trends t ON t.id = a.id ORDER BY a.account_code, a.id`
}

/** Dataset keys and chart buckets are a whitelist, never SQL identifiers supplied by callers. */
export function companyBiLedgerRecordsSql(
	companyId: string,
	filters: CompanyBiFilters,
	asOf: string,
	dataset: CompanyBiDatasetKey,
	bucket: string | undefined,
	series: string,
	page: number,
	pageSize: number
) {
	const current = dataset === "receivables" || dataset === "payables"
	const accountId = dataset.startsWith("account:") ? Number(dataset.slice(8)) : null
	const measure =
		accountId !== null
			? sql`account_movement`
			: dataset === "revenue" ||
				  dataset === "revenue-by-customer" ||
				  dataset === "revenue-by-branch" ||
				  (dataset === "profitability-trend" && series === "revenue")
				? sql`revenue`
				: dataset === "expenses" ||
					  dataset === "expenses-by-account" ||
					  (dataset === "profitability-trend" && series === "expenses")
					? sql`expenses`
					: dataset === "receivables"
						? sql`receivables`
						: dataset === "payables"
							? sql`payables`
							: sql`revenue - expenses`
	const relevant =
		accountId !== null
			? sql`company_account_id = ${accountId}`
			: dataset === "revenue" ||
				  dataset === "revenue-by-customer" ||
				  dataset === "revenue-by-branch" ||
				  (dataset === "profitability-trend" && series === "revenue")
				? sql`account_type IN ('income', 'contra_income')`
				: dataset === "expenses" ||
					  dataset === "expenses-by-account" ||
					  (dataset === "profitability-trend" && series === "expenses")
					? sql`account_type = 'expense'`
					: dataset === "receivables"
						? sql`account_code = '1100'`
						: dataset === "payables"
							? sql`account_code IN ('2000', '2110')`
							: sql`account_type IN ('income', 'contra_income', 'expense')`
	let bucketFilter = sql`true`
	if (bucket !== undefined && bucket !== "total") {
		if (dataset === "profitability-trend" || accountId !== null)
			bucketFilter = sql`bucket::text = ${bucket}`
		else if (dataset === "expenses-by-account")
			bucketFilter = sql`'account:' || account_code = ${bucket}`
		else if (dataset === "revenue-by-customer")
			bucketFilter =
				bucket === "unassigned"
					? sql`customer_id IS NULL`
					: sql`'customer:' || customer_id::text = ${bucket}`
		else if (dataset === "revenue-by-branch")
			bucketFilter =
				bucket === "unassigned"
					? sql`branch_id IS NULL`
					: sql`'branch:' || branch_id::text = ${bucket}`
		else throw new BadRequestException("This dataset does not contain chart buckets.")
	}
	return sql`${companyBiLedgerCte(companyId, filters, asOf)}, selected AS (
		SELECT ledger.*, ${measure} AS amount FROM ledger CROSS JOIN p
		WHERE ${relevant} AND ${current ? sql`entry_date <= p.as_of` : sql`entry_date >= p.period_from AND entry_date < p.period_to`} AND ${bucketFilter}
	), page_rows AS (
		SELECT * FROM selected ORDER BY entry_date DESC, entry_id DESC, line_id DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
	)
	SELECT (SELECT count(*)::int FROM selected) AS total,
		(SELECT COALESCE(sum(amount), 0)::text FROM selected) AS aggregate_total,
		(SELECT COALESCE(jsonb_agg(jsonb_build_object('id', line_id::text,
			'date', to_char(entry_date, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
			'reference', reference_no, 'description', COALESCE(NULLIF(remarks, ''), description),
			'party', party, 'amount', amount::text) ORDER BY entry_date DESC, entry_id DESC, line_id DESC), '[]'::jsonb) FROM page_rows) AS rows
	`
}

export function companyBiCollectionRecordsSql(
	companyId: string,
	filters: CompanyBiFilters,
	bucket: string | undefined,
	page: number,
	pageSize: number
) {
	return sql`${companyBiCollectionCte(companyId, filters)}, selected AS (
		SELECT receipts.* FROM receipts CROSS JOIN p
		WHERE received_at >= p.period_from AND ${bucket === undefined || bucket === "total" ? sql`true` : sql`bucket::text = ${bucket}`}
	), page_rows AS (
		SELECT * FROM selected ORDER BY received_at DESC, id DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
	)
	SELECT (SELECT count(*)::int FROM selected) AS total,
		(SELECT COALESCE(sum(amount), 0)::text FROM selected) AS aggregate_total,
		(SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id::text,
			'date', to_char(received_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'reference', reference,
			'description', CASE WHEN status = 'refund' THEN 'Payment reversal' ELSE 'Customer receipt' END || ' · ' || payment_method,
			'party', party, 'amount', amount::text) ORDER BY received_at DESC, id DESC), '[]'::jsonb) FROM page_rows) AS rows
	`
}
