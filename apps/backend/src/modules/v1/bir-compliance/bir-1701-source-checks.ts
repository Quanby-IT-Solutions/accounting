import { BadRequestException } from "@nestjs/common"
import { sql } from "drizzle-orm"
import { z } from "zod"

import type { DBClient } from "@repo/db/client"
import type { companies } from "@repo/db/schema"

import type { V1Outputs } from "@/config/contract-types"

type Review = NonNullable<V1Outputs["birForms"]["prefill"]["sourceReview"]>
type SourceCheck = NonNullable<Review["sourceChecks"]>[number]
type Company = typeof companies.$inferSelect

/** A return in this workspace cannot reuse another taxpayer's identity or source snapshot. */
export function assert1701IdentityBinding(
	company: Pick<Company, "id" | "tin">,
	filingYear: number,
	formData: Record<string, unknown>
) {
	const rawTin = formData.taxpayerTin
	if (rawTin !== undefined && rawTin !== null && rawTin !== "") {
		if (typeof rawTin !== "string")
			throw new BadRequestException(
				"Enter a valid Form 1701 taxpayer TIN or leave it blank while preparing the draft."
			)
		const text = rawTin.trim(),
			digits = text.replace(/\D/g, "")
		if (text && (!/^[\d\s-]+$/.test(text) || ![9, 12, 14].includes(digits.length)))
			throw new BadRequestException(
				"Enter a valid Form 1701 taxpayer TIN or leave it blank while preparing the draft."
			)
		if (text && digits.slice(0, 9) !== company.tin.replace(/\D/g, "").slice(0, 9))
			throw new BadRequestException(
				"The Form 1701 taxpayer TIN must belong to the current company. Use the correct company workspace for another taxpayer's return."
			)
	}
	if (formData.systemPrefill !== undefined) {
		const source = formData.systemPrefill
		if (
			!source ||
			typeof source !== "object" ||
			Array.isArray(source) ||
			(source as Record<string, unknown>).companyId !== company.id ||
			(source as Record<string, unknown>).filingYear !== filingYear
		)
			throw new BadRequestException(
				"The Form 1701 source snapshot must match the current company and filing year. Reload its sources before saving."
			)
	}
}

function contactFits1701(value: string) {
	if (!/^\+?[\d\s().-]+$/.test(value)) return false
	let digits = value.replace(/\D/g, "")
	if (digits.length > 12 && (value.startsWith("+63") || value.startsWith("0063"))) {
		const subscriber = digits.slice(value.startsWith("0063") ? 4 : 2)
		if (/^\d{9,10}$/.test(subscriber)) digits = `0${subscriber}`
	}
	return digits.length > 0 && digits.length <= 12
}

/** Format checks establish that a stored value can be copied, not its legal validity. */
export function profile1701Identity(company: Company, year: number) {
	const issues: Review["unresolvedFields"] = []
	const field = (
		name: string,
		value: string | null,
		valid: (value: string) => boolean,
		reason: string
	) => {
		const text = value?.trim() ?? ""
		if (!text || !valid(text)) {
			issues.push({ field: name, reason })
			return ""
		}
		return text
	}
	const tin = company.tin?.trim() ?? "",
		digits = tin.replace(/\D/g, "")
	const branch = company.branchCode?.trim() ?? ""
	const normalizedBranch = /^\d{1,5}$/.test(branch) ? branch.padStart(5, "0") : ""
	const storedBranch = digits.length === 12 ? digits.slice(9).padStart(5, "0") : digits.slice(9)
	const validTin =
		/^[\d\s-]+$/.test(tin) &&
		[9, 12, 14].includes(digits.length) &&
		Boolean(normalizedBranch) &&
		(digits.length === 9 || storedBranch === normalizedBranch)
	const taxpayerTin = validTin ? `${digits.slice(0, 9)}${normalizedBranch}` : ""
	if (!taxpayerTin)
		issues.push({
			field: "taxpayerTin",
			reason:
				"The stored TIN or branch code is missing, malformed or conflicting. Verify the registered TIN before copying it.",
		})
	const identity: Record<string, string> = {
		year: String(year),
		taxpayerTin,
		taxpayerName: field(
			"taxpayerName",
			company.legalName,
			() => true,
			"The registered taxpayer name is missing."
		),
		taxpayerRdoCode: field(
			"taxpayerRdoCode",
			company.rdoCode,
			value => /^\d{3}$/.test(value),
			"The stored RDO code must contain exactly three digits."
		),
		registeredAddress: field(
			"registeredAddress",
			company.businessAddress,
			() => true,
			"The registered address is missing."
		),
		zipCode: field(
			"zipCode",
			company.zipCode,
			value => /^\d{4}$/.test(value),
			"The stored ZIP code must contain exactly four digits."
		),
		emailAddress: field(
			"emailAddress",
			company.registeredEmail,
			value => z.email().max(254).safeParse(value).success,
			"The stored registered email address is missing or malformed."
		),
		taxpayerContactNumber: field(
			"taxpayerContactNumber",
			company.registeredPhone,
			contactFits1701,
			"The stored contact must be one complete number using supported phone punctuation and fit the 12-digit Form 1701 grid, including a safe explicit Philippine country-prefix conversion when needed. The original source text is retained; no subscriber digits are invented or truncated."
		),
	}
	return { identity, issues }
}

type SourceCounts = {
	quarterly_total: number
	quarterly_draft: number
	quarterly_final: number
	quarterly_submitted: number
	prior_total: number
	prior_final: number
	prior_submitted: number
	annual_total: number
	annual_draft: number
	annual_final: number
	annual_submitted: number
	personal_candidates: number
	election_candidates: number
	tax_computations: number
	tax_paid_candidates: number
	invoice_count: number
	withholding_count: number
	collection_count: number
	payroll_count: number
}

/** Source counts are an evidence inventory, never a second financial calculation. */
export async function audit1701Sources(
	db: Pick<DBClient, "execute">,
	company: Company,
	review: Review,
	profileIssues: Review["unresolvedFields"]
): Promise<SourceCheck[]> {
	const year = String(review.filingYear),
		prior = review.filingYear - 1
	const companyTin = company.tin.replace(/\D/g, "").slice(0, 9)
	const result = await db.execute(sql`
	 WITH forms AS MATERIALIZED (
	  SELECT f.*,${companyTin.length === 9} AND left(regexp_replace(
	   CASE WHEN f.form_type='1701Q' THEN coalesce(nullif(f.form_data#>>'{taxpayer,tin}',''),f.taxpayer_tin,'')
	    ELSE coalesce(nullif(f.form_data->>'taxpayerTin',''),f.taxpayer_tin,'') END,'[^0-9]','','g'),9)=${companyTin} AS same_tin
	  FROM bir_form_records f WHERE f.company_id=${company.id} AND f.status<>'voided'
	  AND ((f.filing_year=${review.filingYear} AND f.form_type IN ('1701','1701Q'))
	   OR (f.filing_year=${prior} AND f.form_type IN ('1701','1701A','1701-MS')))
	 ), income_tax AS MATERIALIZED (
	  SELECT r.* FROM tax_computation_records r JOIN tax_types t ON t.id=r.tax_type_id
	  WHERE r.company_id=${company.id}
	  AND (r.fiscal_year=${year} OR (nullif(btrim(r.fiscal_year),'') IS NULL AND r.period~('(^|[^0-9])'||${year}||'([^0-9]|$)')))
	  AND (upper(regexp_replace(t.code,'[^A-Za-z0-9]','','g')) IN ('IT','IIT','INCOMETAX','INDIVIDUALINCOMETAX','1701','1701Q')
	   OR lower(btrim(t.name)) IN ('income tax','individual income tax','quarterly income tax','annual income tax'))
	 ), invoices AS MATERIALIZED (
	  SELECT i.* FROM sales_invoice i JOIN gl_journal_entries e ON e.id=i.canonical_journal_entry_id
	   AND e.company_id=i.company_id AND e.branch_id IS NOT DISTINCT FROM i.branch_id
	   AND e.source_module='sales-invoice' AND e.source_document_type='sales_invoice' AND e.source_document_id=i.id::text
	   AND e.status IN ('Posted','Reversed')
	  WHERE i.company_id=${company.id} AND i.status IN ('posted','paid','partially_paid','voided','refunded')
	  AND i.posted_at IS NOT NULL AND nullif(btrim(i.invoice_no),'') IS NOT NULL
	  AND i.transaction_date>=(${review.periodStart}::date::timestamp-interval '8 hours')
	  AND i.transaction_date<((${review.periodEnd}::date+1)::timestamp-interval '8 hours')
	  AND (i.record_origin<>'historical' OR (i.historical_facts_confirmed AND i.historical_receivable_confirmed AND i.evidence_type='original_invoice'))
	 ) SELECT
	 (SELECT count(*)::int FROM forms WHERE form_type='1701Q') AS quarterly_total,
	 (SELECT count(*)::int FROM forms WHERE form_type='1701Q' AND status='draft') AS quarterly_draft,
	 (SELECT count(*)::int FROM forms WHERE form_type='1701Q' AND status='finalized') AS quarterly_final,
	 (SELECT count(*)::int FROM forms WHERE form_type='1701Q' AND status='submitted') AS quarterly_submitted,
	 (SELECT count(*)::int FROM forms WHERE filing_year=${prior}) AS prior_total,
	 (SELECT count(*)::int FROM forms WHERE filing_year=${prior} AND status='finalized') AS prior_final,
	 (SELECT count(*)::int FROM forms WHERE filing_year=${prior} AND status='submitted') AS prior_submitted,
	 (SELECT count(*)::int FROM forms WHERE form_type='1701' AND filing_year=${review.filingYear}) AS annual_total,
	 (SELECT count(*)::int FROM forms WHERE form_type='1701' AND filing_year=${review.filingYear} AND status='draft') AS annual_draft,
	 (SELECT count(*)::int FROM forms WHERE form_type='1701' AND filing_year=${review.filingYear} AND status='finalized') AS annual_final,
	 (SELECT count(*)::int FROM forms WHERE form_type='1701' AND filing_year=${review.filingYear} AND status='submitted') AS annual_submitted,
	 (SELECT count(*)::int FROM forms WHERE same_tin AND coalesce(nullif(form_data->>'dateOfBirth',''),nullif(form_data#>>'{taxpayer,dateOfBirth}',''),nullif(form_data->>'taxpayerLastName',''),nullif(form_data->>'taxpayerCitizenship',''),nullif(form_data->>'civilStatus',''),nullif(form_data->>'spouseTin','')) IS NOT NULL) AS personal_candidates,
	 (SELECT count(*)::int FROM forms WHERE same_tin AND form_type='1701Q' AND coalesce(nullif(form_data#>>'{taxpayer,taxRate}',''),nullif(form_data#>>'{taxpayer,deductionMethod}','')) IS NOT NULL) AS election_candidates,
	 (SELECT count(*)::int FROM income_tax) AS tax_computations,
	 (SELECT count(*)::int FROM income_tax WHERE status='Paid' AND paid_date IS NOT NULL AND paid_date<=now() AT TIME ZONE 'UTC' AND nullif(btrim(payment_reference),'') IS NOT NULL AND final_tax::text NOT IN ('NaN','Infinity','-Infinity') AND final_tax>0) AS tax_paid_candidates,
	 (SELECT count(*)::int FROM invoices) AS invoice_count,
	 (SELECT count(*)::int FROM invoices WHERE withholding_tax>0) AS withholding_count,
	 (SELECT count(*)::int FROM sales_payments p JOIN sales_invoice i ON i.id=p.sales_invoice_id
	  JOIN gl_journal_entries e ON e.id=p.canonical_journal_entry_id AND e.company_id=i.company_id AND e.branch_id IS NOT DISTINCT FROM i.branch_id
	   AND e.source_module='payments' AND e.source_document_type IN ('sales_payment','sales_payment_refund') AND e.source_document_id=p.id::text AND e.status IN ('Posted','Reversed')
	  WHERE i.company_id=${company.id} AND p.status IN ('posted','refund')
	   AND i.status IN ('posted','paid','partially_paid','voided','refunded') AND i.posted_at IS NOT NULL AND nullif(btrim(i.invoice_no),'') IS NOT NULL
	   AND (i.record_origin<>'historical' OR (i.historical_facts_confirmed AND i.historical_receivable_confirmed AND i.evidence_type='original_invoice'))
	   AND p.received_at>=(${review.periodStart}::date::timestamp-interval '8 hours')
	   AND p.received_at<((${review.periodEnd}::date+1)::timestamp-interval '8 hours')) AS collection_count,
	 coalesce((SELECT CASE WHEN jsonb_typeof(payload)='array' THEN jsonb_array_length(payload) ELSE 0 END
	  FROM gam_page_collections WHERE module_key='accounting:payroll' AND collection_key=${company.id}),0) AS payroll_count
	`)
	const counts = (Array.isArray(result) ? result : result.rows)[0] as SourceCounts
	const check = (
		source: string,
		label: string,
		status: SourceCheck["status"],
		recordCount: number | undefined,
		reason: string
	): SourceCheck => ({
		source,
		label,
		status,
		...(recordCount === undefined ? {} : { recordCount }),
		reason,
	})
	const candidates = (count: number): SourceCheck["status"] =>
		count ? "review_required" : "missing"
	return [
		check(
			"company_profile",
			"Registered taxpayer identity",
			profileIssues.length ? "review_required" : "available",
			1,
			profileIssues.length
				? `${profileIssues.length} registered identity fields are missing or cannot be safely copied. Review their individual field messages.`
				: "Saved identity passed the supported TIN, RDO, ZIP, email and contact-format checks and was copied as registered. These checks do not independently verify registration facts or every printed text capacity."
		),
		check(
			"taxpayer_category",
			"Registered taxpayer category",
			company.taxpayerType?.trim() || company.businessRegistrationCategory?.trim()
				? "review_required"
				: "missing",
			company.taxpayerType?.trim() || company.businessRegistrationCategory?.trim() ? 1 : 0,
			"A recorded COR taxpayer type or business-registration category is a review source. It is not automatically converted to an individual Form 1701 category or ATC; a trade name, business activity or Non-VAT status does not determine those fields."
		),
		check(
			"registered_contact",
			"Registered contact number",
			"review_required",
			company.registeredPhone?.trim() ? 1 : 0,
			"The stored contact is not independently verified. Only phone syntax and the 12-digit printed capacity are checked; no missing digits are inferred or padded."
		),
		check(
			"annual_ledger",
			"Annual posted book income",
			review.status === "available"
				? "available"
				: review.status === "empty"
					? "missing"
					: "review_required",
			review.entryCount,
			"Company-owned, mapped and balanced posted/reversed GL movements support book income only. The source hash covers ledger facts only, not these evidence-inventory checks or a completed tax return."
		),
		check(
			"issued_invoices",
			"Issued invoice support",
			counts.invoice_count ? "available" : "missing",
			counts.invoice_count,
			"Counts include only company-owned, confirmed issued invoices linked to their own posted journals in the selected year. They support traceability; gross tax sales and accounting-method mappings remain unconfirmed."
		),
		check(
			"customer_collections",
			"Customer collection / reversal support",
			counts.collection_count ? "available" : "missing",
			counts.collection_count,
			"Company-owned collections linked to their own posted journals are receipt evidence. They are not added to book income again or treated as income-tax payments or credits."
		),
		check(
			"current_annual_returns",
			"Selected-year annual return records",
			candidates(counts.annual_total),
			counts.annual_total,
			`${counts.annual_draft} draft, ${counts.annual_final} finalized and ${counts.annual_submitted} submitted records. App status alone is not proof of BIR filing, an amended-return obligation or tax payment.`
		),
		check(
			"quarterly_1701q_returns",
			"Selected-year Form 1701Q records",
			candidates(counts.quarterly_total),
			counts.quarterly_total,
			`${counts.quarterly_draft} draft, ${counts.quarterly_final} finalized and ${counts.quarterly_submitted} submitted quarterly records. Verify actual filing/payment proofs; cumulative quarterly tax or credit figures must not be summed as annual credits. Missing records do not establish zero quarterly credits.`
		),
		check(
			"prior_annual_returns",
			"Prior-year individual annual returns",
			candidates(counts.prior_total),
			counts.prior_total,
			`${counts.prior_final} finalized and ${counts.prior_submitted} submitted prior-year annual records. Verify carryover choice, amendments, amounts already used and taxpayer identity before bringing forward any excess or loss.`
		),
		check(
			"income_tax_computations",
			"Selected-year income-tax computations",
			candidates(counts.tax_computations),
			counts.tax_computations,
			"Only company-owned records with an identifiable income-tax code/name and selected fiscal year or recorded period are candidates. Computed liabilities are not payment proof or automatic credits."
		),
		check(
			"recorded_income_tax_payments",
			"Recorded income-tax payment candidates",
			candidates(counts.tax_paid_candidates),
			counts.tax_paid_candidates,
			"Candidates require company ownership, income-tax classification, Paid status, positive tax, an actual recorded date and a nonempty payment reference. Bank/BIR proof, unique principal amounts and the return period still require review; no credit is autofilled."
		),
		check(
			"invoice_withholding",
			"Withholding amounts on sales invoices",
			candidates(counts.withholding_count),
			counts.withholding_count,
			"An invoice withholding amount is a source amount, not a received Form 2307. Verify the payee TIN, covered period, income-tax category and unique certificate before claiming a credit; absence does not establish zero credits."
		),
		check(
			"received_2307",
			"Received income-withholding certificates",
			"unsupported",
			undefined,
			"There is no supported received-Form-2307 register linked to this taxpayer. Vendor/final-withholding events or remittances are issued/payer-side records and cannot establish this taxpayer's income-tax credits."
		),
		check(
			"employer_2316",
			"Employer compensation certificates",
			"unsupported",
			undefined,
			"There is no supported employee-TIN/year-specific Form 2316 source register. Employer, compensation, exemptions and income tax withheld require the taxpayer's actual certificates."
		),
		check(
			"payroll_records",
			"Company payroll summaries",
			"unsupported",
			counts.payroll_count,
			"The count covers company payroll summaries from all recorded periods; free-text payroll periods are not treated as annual tax evidence. These aggregates lack employee taxpayer identity, compensation categories and certificate-linked tax withheld, so they cannot establish the proprietor's or spouse's personal employment income or be posted again here."
		),
		check(
			"annual_elections",
			"Selected-year tax and deduction elections",
			candidates(counts.election_candidates),
			counts.election_candidates,
			"Same-TIN quarterly form choices, if present, are candidates requiring first-quarter filing/election proof. Draft defaults, Non-VAT registration, COR tax types and prior-year elections do not establish the selected year's 8% or deduction election."
		),
		check(
			"personal_facts",
			"Personal and spouse facts in saved returns",
			candidates(counts.personal_candidates),
			counts.personal_candidates,
			"Only matching-taxpayer return records with recorded personal details are candidates for review. App user profiles have no verified taxpayer-owner link; no surname, birth date, citizenship, spouse or civil status is inferred."
		),
		check(
			"income_tax_line_mappings",
			"Tax sales, deductions, reliefs and losses",
			"unsupported",
			undefined,
			"Generic chart-of-accounts and VAT/percentage-tax filing classifications do not establish Form 1701 line mappings, deductibility, NOLCO expiry, foreign/special credits or legal relief. Verified tax mappings and supporting records are required."
		),
	]
}
