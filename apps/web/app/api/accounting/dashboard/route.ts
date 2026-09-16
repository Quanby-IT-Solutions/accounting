import { NextResponse } from "next/server"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

import { getSession } from "@/services/better-auth/auth-server"

export const dynamic = "force-dynamic"

export async function GET() {
	const session = await getSession()
	if (!session?.user?.id)
		return NextResponse.json({ message: "Authentication required." }, { status: 401 })
	try {
		const db = createDBClient()
		const result = await db.execute(sql`
   WITH target AS (SELECT company_id FROM users WHERE id = ${session.user.id}),
   invoices AS (
    SELECT i.*, COALESCE(c.name, 'Walk-in Customer') AS customer_name
    FROM sales_invoices i LEFT JOIN customers c ON c.id = i.customer_id AND c.company_id = i.company_id
    WHERE i.company_id = (SELECT company_id FROM target)
     AND i.status IN ('posted', 'paid', 'partially_paid')
   ), periods AS (
    SELECT generate_series(date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila') - interval '5 months',
     date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila'), interval '1 month') AS month
   ), sales AS (
    SELECT date_trunc('month', transaction_date) AS month, SUM(net_amount) AS amount FROM invoices GROUP BY 1
   ), collections AS (
    SELECT date_trunc('month', p.received_at) AS month, SUM(p.amount) AS amount
    FROM sales_payments p JOIN invoices i ON i.id = p.sales_invoice_id
    WHERE p.status = 'posted' GROUP BY 1
   ), recent AS (SELECT * FROM invoices ORDER BY transaction_date DESC, id DESC LIMIT 5),
   outstanding AS (SELECT * FROM invoices WHERE balance_due > 0 ORDER BY due_date ASC NULLS LAST, id DESC LIMIT 5)
   SELECT json_build_object(
    'companyId', (SELECT company_id FROM target),
    'totalSales', COALESCE((SELECT SUM(net_amount) FROM invoices), 0),
    'outstandingBalance', COALESCE((SELECT SUM(GREATEST(balance_due, 0)) FROM invoices), 0),
    'activeClients', (SELECT COUNT(*) FROM customers WHERE company_id = (SELECT company_id FROM target) AND is_active),
    'newClients', (SELECT COUNT(*) FROM customers WHERE company_id = (SELECT company_id FROM target) AND created_at >= date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila') AND created_at < date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Manila') + interval '1 month'),
    'clientsWithBalance', (SELECT COUNT(DISTINCT customer_id) FROM invoices WHERE balance_due > 0),
    'hasTemplate', EXISTS (SELECT 1 FROM receipt_templates WHERE company_id = (SELECT company_id FROM target)),
    'chart', (SELECT json_agg(json_build_object('month', to_char(p.month, 'Mon YYYY'), 'sales', COALESCE(s.amount, 0), 'collections', COALESCE(c.amount, 0)) ORDER BY p.month)
     FROM periods p LEFT JOIN sales s ON s.month = p.month LEFT JOIN collections c ON c.month = p.month),
    'recentSales', COALESCE((SELECT json_agg(json_build_object('id', id, 'invoice', COALESCE(invoice_no, receipt_no), 'customer', customer_name, 'amount', net_amount, 'status', status) ORDER BY transaction_date DESC, id DESC) FROM recent), '[]'::json),
    'outstandingInvoices', COALESCE((SELECT json_agg(json_build_object('id', id, 'invoice', COALESCE(invoice_no, receipt_no), 'customer', customer_name, 'balance', balance_due) ORDER BY due_date ASC NULLS LAST, id DESC) FROM outstanding), '[]'::json),
    'generatedAt', CURRENT_TIMESTAMP
   ) AS data
  `)
		const rows = Array.isArray(result)
			? result
			: ((result as unknown as { rows?: Array<{ data: unknown }> }).rows ?? [])
		return NextResponse.json((rows[0] as { data: unknown })?.data, {
			headers: { "Cache-Control": "private, no-store" },
		})
	} catch {
		return NextResponse.json(
			{ message: "Unable to load your company dashboard. Please retry." },
			{ status: 500 }
		)
	}
}
