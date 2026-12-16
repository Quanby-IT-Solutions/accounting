import { sql } from "drizzle-orm"

import { REPORT_STATUSES, type InvoiceReportInput } from "./invoice-report-policy"

/** One statement shares the filtered snapshot between its financial summaries and bounded rows. */
export function invoiceReportQuery(
	companyId: string,
	branchId: number | null,
	input: InvoiceReportInput,
	limit: number
) {
	const branch = branchId === null ? sql`` : sql`AND i.branch_id = ${branchId}`
	// "Posted" covers every issued invoice; payment is not a separate status (owner, 2026-12-17).
	const status =
		input.status === "posted"
			? sql`AND i.status::text IN ('posted','paid','partially_paid')`
			: input.status
				? sql`AND i.status::text = ${input.status}`
				: sql``
	const ownBilling = input.ownBillingOnly
		? sql`AND i.own_billing=true AND i.status::text <> 'draft'`
		: sql``
	const delivery = input.deliveryStatus
		? sql`AND s."deliveryStatus" = ${input.deliveryStatus}`
		: sql``
	// strpos implements a literal, case-insensitive search; '%'/'_' are never wildcards.
	const search = input.search
		? sql`AND strpos(lower(concat_ws(' ',s."invoiceNo",s."customerName",s."branchName")),lower(${input.search})) > 0`
		: sql``
	const notRejected = /^\s*\[REJECTED\]/i.source
	return sql`
		WITH source AS MATERIALIZED (
			SELECT i.id, i.company_id, i.branch_id AS "branchId", i.net_amount AS original,
				i.amount_paid AS settled, i.canonical_journal_entry_id,
				CASE WHEN i.status::text='draft' THEN '' ELSE coalesce(nullif(btrim(i.invoice_no),''),i.receipt_no) END AS "invoiceNo",
				to_char(i.transaction_date,'YYYY-MM-DD') AS "issueDate",
				CASE WHEN issued.receipt IS NOT NULL THEN nullif(issued.receipt->>'branchName','')
					ELSE b.name END AS "branchName",
				CASE WHEN issued.receipt IS NOT NULL THEN nullif(issued.receipt->>'customerName','')
					ELSE c.name END AS "customerName", i.status::text AS status,
				CASE WHEN nullif(btrim(to_jsonb(i)->>'buyer_delivery_status'),'') IS NULL THEN 'not_sent'
					WHEN to_jsonb(i)->>'buyer_delivery_status' IN ('pending','sent','failed')
					THEN to_jsonb(i)->>'buyer_delivery_status' ELSE 'unknown' END AS "deliveryStatus"
			FROM sales_invoice i
			LEFT JOIN branches b ON b.id=i.branch_id AND b.company_id=i.company_id
			LEFT JOIN customers c ON c.id=i.customer_id AND c.company_id=i.company_id
			LEFT JOIN LATERAL (
				SELECT d.snapshot->'receipt' AS receipt FROM transaction_documents d
				WHERE d.company_id=i.company_id AND d.invoice_id=i.id
					AND d.kind='invoice' AND d.event='invoice_posted'
					AND d.snapshot->'receipt'->>'companyId'=i.company_id
				ORDER BY d.created_at ASC,d.id ASC LIMIT 1
			) issued ON true
			WHERE i.company_id=${companyId} ${branch} ${status} ${ownBilling}
				AND i.record_origin='system_issued'
				AND coalesce(to_jsonb(i)->>'manual_serial','')=''
				AND i.status::text IN (${sql.join(
					REPORT_STATUSES.map(value => sql`${value}`),
					sql`,`
				)})
				AND i.transaction_date >= ${input.from}::date
				AND i.transaction_date < (${input.to}::date + interval '1 day')
		), filtered AS MATERIALIZED (
			SELECT s.* FROM source s WHERE true ${delivery} ${search}
		), evidence AS (
			SELECT s.*, s.status IN ('posted','paid','partially_paid','refunded') AND EXISTS (
				SELECT 1 FROM gl_journal_entries j WHERE j.id=s.canonical_journal_entry_id
				AND j.company_id=s.company_id AND j.branch_id IS NOT DISTINCT FROM s."branchId"
				AND j.status='Posted' AND j.source_module='sales-invoice' AND j.source_document_id=s.id::text
			) AS included,
			coalesce(cm.amount,0) AS credit_memos, coalesce(rf.standalone,0) AS standalone_refunds,
			coalesce(rf.tender,0) AS tender_refunds,
			coalesce(cm.invalid,false) AS invalid_credit_evidence,
			coalesce(rf.invalid,false) AS invalid_refund_evidence
			FROM filtered s
			LEFT JOIN LATERAL (
				SELECT sum(r.return_amount) AS amount, bool_or(r.return_amount < 0 OR NOT EXISTS (
					SELECT 1 FROM gl_journal_entries j WHERE j.id=r.reversal_journal_entry_id
					AND j.company_id=s.company_id AND j.branch_id IS NOT DISTINCT FROM s."branchId"
					AND j.status='Posted' AND j.source_module='sales-returns' AND j.source_document_id=r.id::text
				)) AS invalid
				FROM sales_returns r WHERE r.sales_invoice_id=s.id
				AND r.reversal_journal_entry_id IS NOT NULL AND r.returned_at > '1970-01-01'::timestamp
				AND r.reason !~* ${notRejected}
			) cm ON true
			LEFT JOIN LATERAL (
				SELECT sum(f.refund_amount) FILTER (WHERE links.link_count=0) AS standalone,
					sum(f.refund_amount) FILTER (WHERE f.refund_method::text <> 'credit') AS tender,
					bool_or(f.refund_amount < 0 OR links.link_count > 1 OR (links.link_count=1 AND links.valid_count<>1) OR NOT EXISTS (
						SELECT 1 FROM gl_journal_entries j WHERE j.id=f.reversal_journal_entry_id
						AND j.company_id=s.company_id AND j.branch_id IS NOT DISTINCT FROM s."branchId"
						AND j.status='Posted' AND j.source_module='refund-transactions' AND j.source_document_id=f.id::text
					)) AS invalid
				FROM refund_transactions f
				LEFT JOIN LATERAL (
					SELECT count(*) AS link_count, count(*) FILTER (
						WHERE r.sales_invoice_id=s.id AND r.returned_at > '1970-01-01'::timestamp
						AND r.reason !~* ${notRejected} AND EXISTS (
							SELECT 1 FROM gl_journal_entries j WHERE j.id=r.reversal_journal_entry_id
							AND j.company_id=s.company_id AND j.branch_id IS NOT DISTINCT FROM s."branchId"
							AND j.status='Posted' AND j.source_module='sales-returns' AND j.source_document_id=r.id::text
						)
					) AS valid_count FROM sales_returns r WHERE r.linked_refund_id=f.id
				) links ON true
				WHERE f.sales_invoice_id=s.id AND f.reversal_journal_entry_id IS NOT NULL
				AND f.refunded_at > '1970-01-01'::timestamp AND f.reason !~* ${notRejected}
			) rf ON true
		), figures AS MATERIALIZED (
			SELECT *, credit_memos+standalone_refunds AS credits,
				original-credit_memos-standalone_refunds AS net,
				greatest(original-credit_memos-standalone_refunds-settled,0) AS outstanding,
				original < 0 OR invalid_refund_evidence OR tender_refunds < 0
				OR (included AND (invalid_credit_evidence OR settled < 0 OR credit_memos < 0
					OR standalone_refunds < 0 OR tender_refunds < 0 OR credit_memos+standalone_refunds > original)) AS invalid
			FROM evidence
		), preview AS (
			SELECT id,"invoiceNo","issueDate","branchId","branchName","customerName",status,"deliveryStatus",
				included AS "includedInFinancials", original::text AS "originalAmount",
				credit_memos::text AS "postedCreditMemoAmount", standalone_refunds::text AS "postedStandaloneRefundAmount",
				tender_refunds::text AS "postedTenderRefundAmount", outstanding::text AS "outstandingAmount"
			FROM figures ORDER BY "issueDate" DESC,id DESC LIMIT ${limit}
		)
		SELECT jsonb_build_object(
			'recordCount',count(*)::text, 'issuedCount',(count(*) FILTER (WHERE included))::text,
			'draftCount',(count(*) FILTER (WHERE status='draft'))::text,
			'voidedCount',(count(*) FILTER (WHERE status='voided'))::text,
			'cancelledCount',(count(*) FILTER (WHERE status='cancelled'))::text,
			'originalInvoiced',coalesce(sum(original) FILTER (WHERE included),0)::text,
			'credits',coalesce(sum(credits) FILTER (WHERE included),0)::text,
			'netInvoiced',coalesce(sum(net) FILTER (WHERE included),0)::text,
			'outstanding',coalesce(sum(outstanding) FILTER (WHERE included),0)::text,
			'tenderRefunds',coalesce(sum(tender_refunds),0)::text
		) AS totals, coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p."issueDate" DESC,p.id DESC) FROM preview p),'[]'::jsonb) AS rows,
		jsonb_build_object(
			'appliedPayments', round(coalesce(sum(net-outstanding) FILTER (WHERE included), 0), 2)::text,
			'fullySettledCount', count(*) FILTER (WHERE included AND outstanding=0),
			'openBalanceCount', count(*) FILTER (WHERE included AND outstanding>0),
			'daily', coalesce((
				SELECT jsonb_agg(to_jsonb(d) ORDER BY d."issueDate") FROM (
					SELECT "issueDate", round(sum(net), 2)::text AS "netInvoiced",
						round(sum(net-outstanding), 2)::text AS "appliedPayments", count(*) AS "issuedCount"
					FROM figures WHERE included GROUP BY "issueDate"
				) d
			), '[]'::jsonb),
			'topCustomers', coalesce((
				SELECT jsonb_agg(jsonb_build_object('customerName', t."customerName",
					'netInvoiced', t.net::text, 'issuedCount', t.issued) ORDER BY t.net DESC, t."customerName") FROM (
					SELECT nullif(btrim("customerName"),'') AS "customerName", round(sum(net), 2) AS net, count(*) AS issued
					FROM figures WHERE included GROUP BY 1 HAVING sum(net) > 0
					ORDER BY net DESC, 1 LIMIT 5
				) t
			), '[]'::jsonb)
		) AS analytics,
		coalesce(bool_or(invalid),false) AS invalid FROM figures
	`
}
