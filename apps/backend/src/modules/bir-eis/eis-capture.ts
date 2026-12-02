import { sql } from "drizzle-orm"

import { enqueueEisSubmission } from "./eis-repository"
import { isStandaloneEisAuthorized } from "./eis-standalone-policy"

type Transaction = { execute(query: any): Promise<any> }
const rows = (result: any): any[] => (Array.isArray(result) ? result : (result?.rows ?? []))

/** Legacy CAS capture is paused; the independent immutable invoice archive retains source facts. */
export async function capturePostedInvoiceForEis(
	tx: Transaction,
	invoiceId: number,
	lines: Record<string, unknown>[]
) {
	if (!isStandaloneEisAuthorized()) return null
	const source = rows(
		await tx.execute(sql`
		SELECT jsonb_build_object('id',i.id,'companyId',i.company_id,'documentNo',i.invoice_no,
		 'transactionDate',to_char(i.transaction_date,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'sellerVatRegistrationType',i.seller_vat_registration_type,
		 'netAmount',i.net_amount::text,'outputVatAmount',i.output_vat_amount::text,
		 'vatableAmount',i.vatable_amount::text,'vatExemptAmount',i.vat_exempt_amount::text,
		 'zeroRatedAmount',i.zero_rated_amount::text,'withholdingTax',i.withholding_tax::text) AS invoice,
		 jsonb_build_object('tin',c.tin,'branchCode',CASE WHEN b.is_head_office OR i.branch_id IS NULL THEN c.branch_code ELSE b.code END,
		 'registeredName',c.legal_name,'businessName',c.trade_name,'email',coalesce(b.contact_email,c.registered_email),
		 'address',coalesce(b.address,c.business_address),'ptuNo',coalesce(
		 (SELECT ds.ptu_no FROM document_series ds WHERE ds.company_id=i.company_id AND ds.document_type IN(i.document_type,'invoice')
		 AND ds.is_primary AND ds.is_active AND ds.status='active' ORDER BY (ds.document_type=i.document_type) DESC,ds.id LIMIT 1),b.permit_to_use_no,'')) AS seller,
		 jsonb_build_object('name',coalesce(u.name,''),'tin',coalesce(u.tin,''),'email',coalesce(u.email,''),'address',coalesce(u.address,'')) AS buyer
		FROM sales_invoice i JOIN companies c ON c.id=i.company_id
		LEFT JOIN branches b ON b.id=i.branch_id AND b.company_id=i.company_id
		LEFT JOIN customers u ON u.id=i.customer_id AND u.company_id=i.company_id
		WHERE i.id=${invoiceId} AND i.record_origin='system_issued' AND i.status IN('posted','paid','partially_paid')
	`)
	)[0]
	if (!source) throw new Error("EIS_POSTED_SOURCE_MISSING")
	const capturedLines = lines.map(line =>
		Object.fromEntries(
			[
				"lineNo",
				"description",
				"unit",
				"quantity",
				"taxType",
				"revenueAmount",
				"outputVatAmount",
				"eisNetBase",
				"eisNetDiscount",
				"eisDiscountCategory",
				"eisTaxSales",
			].map(key => [key, line[key] ?? null])
		)
	)
	const snapshot = {
		version: 1,
		profile: "cas-v2.1",
		invoice: source.invoice,
		seller: source.seller,
		buyer: source.buyer,
		lines: capturedLines,
	}
	return enqueueEisSubmission(tx, {
		companyId: source.invoice.companyId,
		invoiceId,
		documentNo: source.invoice.documentNo,
		snapshot,
	})
}
