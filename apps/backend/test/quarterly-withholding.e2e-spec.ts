import { randomInt, randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { eq } from "drizzle-orm"

import { fqTotals } from "@repo/contracts/bir-1601fq"
import { createDBClient, type PooledDBClient } from "@repo/db/client"
import {
	apSupplierInvoices,
	birFormRecords,
	companies,
	financeChartAccounts,
	glJournalEntries,
	glJournalEntryLines,
	suppliers,
	users,
} from "@repo/db/schema"

import { BirComplianceService } from "@/modules/v1/bir-compliance/bir-compliance.service"
import { FinalWithholdingService } from "@/modules/v1/bir-compliance/final-withholding.service"
import { QuarterlyWithholdingService } from "@/modules/v1/bir-compliance/quarterly-withholding.service"

jest.mock("@repo/contracts", () => jest.requireActual("../../../packages/contracts/src/app-roles"))
const url = process.env.FWT_TEST_DATABASE_URL
const isolated = url ? describe : describe.skip
isolated("1601-FQ quarterly source-to-return integration (isolated PostgreSQL only)", () => {
	let db: PooledDBClient,
		fwt: FinalWithholdingService,
		bir: BirComplianceService,
		fq: QuarterlyWithholdingService
	let company: string,
		actor: string,
		otherActor: string,
		supplier: number,
		wb: number,
		wf: number,
		cash: number
	let wbRule: number, wfRule: number, oldUrl: string | undefined
	let sequence = 0
	jest.setTimeout(60000)
	beforeAll(async () => {
		const target = new URL(url!)
		if (
			target.hostname !== "127.0.0.1" ||
			target.port !== "55443" ||
			target.pathname !== "/qaccounting_journal_flow_0619f"
		)
			throw new Error("Refusing non-isolated FWT test database")
		oldUrl = process.env.DATABASE_URL
		process.env.DATABASE_URL = url!
		db = createDBClient(url!)
		await db.$client.query(
			readFileSync(
				resolve(
					__dirname,
					"../../../packages/db/src/migrations/20261106120000_final_withholding_register.sql"
				),
				"utf8"
			)
		)
		await db.$client.query(
			readFileSync(
				resolve(
					__dirname,
					"../../../packages/db/src/migrations/20261106160000_quarterly_final_withholding.sql"
				),
				"utf8"
			)
		)
		fq = new QuarterlyWithholdingService()
		fwt = new FinalWithholdingService()
		bir = new BirComplianceService()
	})
	afterAll(async () => {
		if (db) await db.$client.end()
		if (oldUrl === undefined) delete process.env.DATABASE_URL
		else process.env.DATABASE_URL = oldUrl
	})
	beforeEach(async () => {
		company = `fwt-${randomUUID()}`
		actor = `${company}-user`
		otherActor = `${company}-other`
		await db.insert(companies).values({
			id: company,
			legalName: "FWT E2E COMPANY",
			tradeName: "FWT E2E",
			tin: String(randomInt(100000000, 999999999)),
			businessAddress: "Test address",
			zipCode: "1000",
			rdoCode: "039",
			registeredEmail: "fwt@example.invalid",
			registeredPhone: "09170000000",
			birCertificateOfRegistrationNo: "SYNTHETIC",
			registeredTaxTypes: [
				{
					id: "fq",
					taxType: "Final Withholding Tax",
					formType: "1601-FQ",
					filingFrequency: "Quarterly",
					filingStartDate: "2026-01-01",
					filingDueDate: "",
				},
				{
					id: "fwt",
					taxType: "Final Withholding Tax",
					formType: "0619-F",
					filingFrequency: "Monthly",
					filingStartDate: "2026-01-01",
					filingDueDate: "",
				},
			],
		})
		await db.insert(users).values([
			{
				id: actor,
				companyId: company,
				name: "Test accountant",
				email: `${actor}@example.invalid`,
				role: "accountant",
			},
			{
				id: otherActor,
				companyId: `${company}-other`,
				name: "Other accountant",
				email: `${otherActor}@example.invalid`,
				role: "accountant",
			},
		])
		const [payee] = await db
			.insert(suppliers)
			.values({
				companyId: company,
				supplierNo: company,
				name: "Synthetic payee",
				tin: "123456789",
			})
			.returning()
		supplier = payee!.id
		const accounts = await db
			.insert(financeChartAccounts)
			.values([
				{ accountCode: `${company}-WB`, title: "FWT WB", classification: "liability" },
				{ accountCode: `${company}-WF`, title: "FWT WF", classification: "liability" },
				{ accountCode: `${company}-cash`, title: "Cash", classification: "asset" },
			])
			.returning()
		wb = accounts[0]!.id
		wf = accounts[1]!.id
		cash = accounts[2]!.id
		const common = {
			name: "Synthetic reviewed rule",
			incomeAtc: "WI730",
			incomeNature: "Synthetic income",
			payeeClassification: "Individual",
			residency: "Resident",
			legalBasis: "Synthetic rule for engineering test only",
			rate: "10",
			effectiveFrom: "2026-01-01",
			effectiveTo: "2026-12-31",
			treatyEvidence: "",
		}
		wbRule = (await fwt.addRule({ ...common, category: "WB", payableAccountId: wb }, actor)).id
		wfRule = (await fwt.addRule({ ...common, category: "WF", payableAccountId: wf }, actor)).id
	})
	async function journal(
		account: number,
		amount: string,
		month = "2026-10",
		debit = false,
		reversedEntryId?: number,
		entryTimestamp?: string
	) {
		const [entry] = await db
			.insert(glJournalEntries)
			.values({
				companyId: company,
				entryDate: new Date(entryTimestamp ?? `${month}-10T00:00:00Z`),
				description: "Synthetic FWT journal",
				referenceNo: `${company}-${++sequence}`,
				period: month,
				fiscalYear: "2026",
				status: "Posted",
				supplierId: supplier,
				isManual: true,
				reversedEntryId,
			})
			.returning()
		const [line] = await db
			.insert(glJournalEntryLines)
			.values([
				{
					entryId: entry!.id,
					lineNo: 1,
					accountId: account,
					creditAmount: debit ? "0" : amount,
					debitAmount: debit ? amount : "0",
				},
				{
					entryId: entry!.id,
					lineNo: 2,
					accountId: cash,
					debitAmount: debit ? "0" : amount,
					creditAmount: debit ? amount : "0",
				},
			])
			.returning()
		return { entryId: entry!.id, lineId: line!.id }
	}
	async function classify(
		ruleId: number,
		source: { lineId: number },
		taxBase = "10000",
		purchaseInvoiceId?: number
	) {
		return fwt.addEvent(
			{
				ruleId,
				journalLineId: source.lineId,
				supplierId: supplier,
				taxBase,
				recognitionDate: "2026-10-10",
				recognitionBasis: "Income accrued and payable on this date",
				evidenceReference: "SYNTHETIC-EVIDENCE",
				reviewed: true,
				purchaseInvoiceId,
			},
			actor
		)
	}
	const request = (category = "WF", originalFormId?: number) => ({
		monthOf: "2026-10",
		taxTypeCode: category,
		completenessConfirmed: true,
		originalFormId,
	})
	async function saveGenerated(category = "WF", originalFormId?: number) {
		const prefill = await bir.prefillForm(
			{
				formType: "0619-F",
				periodStart: "2026-10-01",
				periodEnd: "2026-10-31",
				fwtCategory: category as "WF" | "WB",
				completenessConfirmed: true,
				originalFormId,
			},
			actor
		)
		const data = {
			...prefill.formData,
			category: "private",
			dueDate: "2026-11-10",
			filingDetailsConfirmed: true,
			nonIndividualSignatoryName: "TEST SIGNATORY",
			surcharge: "0",
			interest: "0",
			compromise: "0",
		}
		return bir.saveForm(
			{
				formType: "0619-F",
				formVersion: "January 2018",
				filingYear: 2026,
				periodStart: "2026-10-01",
				periodEnd: "2026-10-31",
				formData: data,
				templatePath: "/bir-forms/0619-F-Jan-2018-rev-final.pdf",
				status: "generated",
			},
			actor
		)
	}
	const quarterRequest = (originalFormId?: number) => ({
		year: "2026",
		quarter: "4",
		completenessConfirmed: true,
		originalFormId,
	})
	async function quarterSource(month: string, amount = "1000.00", review = true) {
		const source = await journal(wf, amount, month)
		const event = await fwt.addEvent(
			{
				ruleId: wfRule,
				journalLineId: source.lineId,
				supplierId: supplier,
				taxBase: String(Number(amount) * 10),
				recognitionDate: `${month}-10`,
				recognitionBasis: "Synthetic accrual",
				evidenceReference: "SYNTHETIC",
				reviewed: true,
			},
			actor
		)
		if (review)
			await fq.review(
				{
					eventId: event.id,
					destination: "1601-FQ",
					treatment: "regular",
					legalBasis: "Synthetic fixture",
					evidenceReference: "SYNTHETIC",
					validFrom: "2026-01-01",
					validTo: "2026-12-31",
					confirmationStatus: "not_applicable",
					reviewed: true,
				},
				actor
			)
		return { ...source, eventId: event.id }
	}
	async function saveQuarter(originalFormId?: number) {
		const prefill = await bir.prefillForm(
			{
				formType: "1601-FQ",
				periodStart: "2026-10-01",
				periodEnd: "2026-12-31",
				completenessConfirmed: true,
				originalFormId,
			},
			actor
		)
		return bir.saveForm(
			{
				formType: "1601-FQ",
				filingYear: 2026,
				periodStart: "2026-10-01",
				periodEnd: "2026-12-31",
				templatePath: "/bir-forms/1601-FQ-2020-final.pdf",
				status: "generated",
				formData: {
					...prefill.formData,
					category: "private",
					sheetsAttached: "0",
					nonIndividualSignatoryName: "TEST OFFICER",
					filingDetailsConfirmed: true,
					surcharge: "0",
					interest: "0",
					compromise: "0",
				},
			},
			actor
		)
	}
	it("includes month three, excludes WB, and keeps monthly sources unchanged after quarterly review", async () => {
		const one = await quarterSource("2026-10", "1000.00", false)
		const before = await fwt.generate(request(), actor)
		await fq.review(
			{
				eventId: one.eventId,
				destination: "1601-FQ",
				treatment: "regular",
				legalBasis: "Fixture",
				evidenceReference: "Fixture",
				validFrom: "2026-01-01",
				validTo: "2026-12-31",
				confirmationStatus: "not_applicable",
				reviewed: true,
			},
			actor
		)
		expect((await fwt.generate(request(), actor)).fwtSourceHash).toBe(before.fwtSourceHash)
		await quarterSource("2026-11", "2000.00")
		await quarterSource("2026-12", "3000.00")
		const wbSource = await journal(wb, "400.00")
		await classify(wbRule, wbSource, "4000")
		const generated = await fq.generate(quarterRequest(), actor)
		expect(generated.fqSources).toHaveLength(3)
		expect(generated.fqExcluded).toHaveLength(1)
		expect(fqTotals(generated).withheld).toBe("6000.00")
		const saved = await saveQuarter()
		expect((await saveQuarter()).id).toBe(saved.id)
		await expect(bir.exportForm({ id: saved.id, format: "json" }, actor)).resolves.toBeDefined()
	})
	it("deducts only recorded BIR payments and supports quarterly amendment payment lineage", async () => {
		await quarterSource("2026-10", "1000.00")
		await quarterSource("2026-12", "2000.00")
		const monthly = await saveGenerated()
		expect(fqTotals(await fq.generate(quarterRequest(), actor)).due).toBe("3000.00")
		await db
			.update(birFormRecords)
			.set({ status: "submitted" })
			.where(eq(birFormRecords.id, monthly.id))
		const payment = await journal(wf, "1000.00", "2026-11", true)
		await fwt.addRemittance(
			{
				formId: monthly.id,
				journalLineId: payment.lineId,
				basicTax: "1000.00",
				paymentDate: "2026-11-10",
				reference: "TEST-BIR",
				evidenceReference: "SYNTHETIC proof",
				reviewed: true,
			},
			actor
		)
		const quarter = await saveQuarter()
		expect(quarter.formData.firstMonthRemittance).toBe("1000.00")
		expect(fqTotals(quarter.formData).due).toBe("2000.00")
		await db
			.update(birFormRecords)
			.set({ status: "submitted" })
			.where(eq(birFormRecords.id, quarter.id))
		const finalPayment = await journal(wf, "2000.00", "2027-01", true)
		await fwt.addRemittance(
			{
				formId: quarter.id,
				journalLineId: finalPayment.lineId,
				basicTax: "2000.00",
				paymentDate: "2027-01-10",
				reference: "TEST-QUARTER",
				evidenceReference: "SYNTHETIC proof",
				reviewed: true,
			},
			actor
		)
		const amendment = await fq.generate(quarterRequest(quarter.id), actor)
		expect(amendment.previouslyFiledRemittance).toBe("2000.00")
		expect(fqTotals(amendment).due).toBe("0.00")
		await expect(
			fwt.addRemittance(
				{
					formId: quarter.id,
					journalLineId: finalPayment.lineId,
					basicTax: "2000.00",
					paymentDate: "2027-01-10",
					reference: "DUPLICATE",
					evidenceReference: "SYNTHETIC",
					reviewed: true,
				},
				actor
			)
		).rejects.toThrow()
	})
	it("blocks unclassified liabilities and missing quarterly reviews", async () => {
		const source = await journal(wf, "1000.00")
		await expect(fq.generate(quarterRequest(), actor)).rejects.toThrow("Unclassified")
		await classify(wfRule, source)
		await expect(fq.generate(quarterRequest(), actor)).rejects.toThrow("quarterly destination")
	})
	it("preserves treaty details, disjoint totals and prevents a foreign-company review", async () => {
		await quarterSource("2026-10")
		const second = await quarterSource("2026-12", "2000.00", false)
		const input = {
			eventId: second.eventId,
			destination: "1601-FQ" as const,
			treatment: "treaty" as const,
			legalBasis: "Treaty fixture",
			evidenceReference: "Fixture",
			country: "US",
			treatyArticle: "Fixture article",
			residencyEvidence: "Synthetic TRC",
			eligibilityEvidence: "Synthetic beneficial owner evidence",
			validFrom: "2026-01-01",
			validTo: "2026-12-31",
			confirmationStatus: "pending" as const,
			reviewed: true as const,
		}
		await expect(fq.review(input, otherActor)).rejects.toThrow()
		await fq.review(input, actor)
		const generated = await fq.generate(quarterRequest(), actor)
		expect(generated.taxTreatyPayees).toBe("yes")
		expect(generated.treatyScheduleRows[0]?.treatyCodeCountry).toBe("US")
		expect(fqTotals(generated)).toMatchObject({ regular: "1000.00", treaty: "2000.00" })
	})
	it("blocks tampered values, stale journals and review without confirmation", async () => {
		const source = await quarterSource("2026-10")
		const generated = await fq.generate(quarterRequest(), actor)
		await expect(fq.verify({ ...generated, firstMonthRemittance: "10" }, actor)).rejects.toThrow(
			"overridden"
		)
		await expect(fq.verify(generated, actor, true)).rejects.toThrow("Confirm")
		await db
			.update(glJournalEntryLines)
			.set({ creditAmount: "1001.00" })
			.where(eq(glJournalEntryLines.id, source.lineId))
		await expect(fq.generate(quarterRequest(), actor)).rejects.toThrow("changed")
	})
	it("supports confirmed nil but rejects incomplete quarters and missing completeness", async () => {
		expect(fqTotals(await fq.generate(quarterRequest(), actor)).withheld).toBe("0.00")
		await expect(
			fq.generate({ ...quarterRequest(), completenessConfirmed: false }, actor)
		).rejects.toThrow("Confirm")
		await expect(
			bir.prefillForm(
				{
					formType: "1601-FQ",
					periodStart: "2026-11-01",
					periodEnd: "2026-12-31",
					completenessConfirmed: true,
				},
				actor
			)
		).rejects.toThrow("complete calendar")
	})
	it("rejects changed form period and immutable reviewed drafts", async () => {
		await quarterSource("2026-10")
		const saved = await saveQuarter()
		await expect(
			bir.saveForm(
				{
					id: saved.id,
					formType: "1601-FQ",
					filingYear: 2026,
					periodStart: "2026-07-01",
					periodEnd: "2026-09-30",
					formData: saved.formData,
					templatePath: saved.templatePath,
					status: "generated",
				},
				actor
			)
		).rejects.toThrow()
		await bir.setFormStatus({ id: saved.id, status: "reviewed" }, actor)
		await expect(saveQuarter()).rejects.toThrow("immutable")
	})
	it("keeps prior monthly and quarterly snapshots valid when later-period rules are added", async () => {
		await quarterSource("2026-10")
		const monthly = await saveGenerated(),
			quarterly = await saveQuarter()
		await fwt.addRule(
			{
				name: "Later-year fixture",
				category: "WF",
				payableAccountId: wf,
				incomeAtc: "WI730",
				incomeNature: "Synthetic income",
				payeeClassification: "Individual",
				residency: "Resident",
				legalBasis: "Synthetic rule only",
				rate: "10",
				effectiveFrom: "2027-01-01",
				effectiveTo: "2027-12-31",
				treatyEvidence: "",
			},
			actor
		)
		await expect(fwt.verify(monthly.formData, actor, true)).resolves.toBeDefined()
		await expect(fq.verify(quarterly.formData, actor, true)).resolves.toBeDefined()
	})
	it("excludes a same-quarter reversal and blocks a cross-quarter reversal", async () => {
		const same = await quarterSource("2026-10")
		await journal(wf, "1000.00", "2026-11", true, same.entryId)
		expect(fqTotals(await fq.generate(quarterRequest(), actor)).withheld).toBe("0.00")
		const cross = await quarterSource("2026-12")
		await journal(wf, "1000.00", "2027-01", true, cross.entryId)
		await expect(fq.generate(quarterRequest(), actor)).rejects.toThrow("crosses quarters")
	})
	it("includes Philippine quarter-start midnight stored on the previous UTC day", async () => {
		const source = await journal(wf, "1000.00", "2026-10", false, undefined, "2026-09-30T16:00:00Z")
		const event = await fwt.addEvent(
			{
				ruleId: wfRule,
				journalLineId: source.lineId,
				supplierId: supplier,
				taxBase: "10000",
				recognitionDate: "2026-10-01",
				recognitionBasis: "Philippine midnight fixture",
				evidenceReference: "Fixture",
				reviewed: true,
			},
			actor
		)
		await fq.review(
			{
				eventId: event.id,
				destination: "1601-FQ",
				treatment: "regular",
				legalBasis: "Fixture",
				evidenceReference: "Fixture",
				validFrom: "2026-01-01",
				validTo: "2026-12-31",
				confirmationStatus: "not_applicable",
				reviewed: true,
			},
			actor
		)
		expect(fqTotals(await fq.generate(quarterRequest(), actor)).withheld).toBe("1000.00")
	})
	it("excludes a properly reviewed separate WF quarterly destination", async () => {
		const source = await quarterSource("2026-10", "1000.00", false)
		await fq.review(
			{
				eventId: source.eventId,
				destination: "1603Q",
				treatment: "regular",
				legalBasis: "Fixture fringe stream",
				evidenceReference: "Fixture",
				validFrom: "2026-01-01",
				validTo: "2026-12-31",
				confirmationStatus: "not_applicable",
				reviewed: true,
			},
			actor
		)
		expect(fqTotals(await fq.generate(quarterRequest(), actor)).withheld).toBe("0.00")
	})
})
