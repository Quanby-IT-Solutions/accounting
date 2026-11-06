import { randomInt, randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"

import { createDBClient, type PooledDBClient } from "@repo/db/client"
import {
	apSupplierInvoices,
	companies,
	financeChartAccounts,
	glJournalEntries,
	glJournalEntryLines,
	suppliers,
	users,
} from "@repo/db/schema"

import { BirComplianceService } from "@/modules/v1/bir-compliance/bir-compliance.service"
import { FinalWithholdingService } from "@/modules/v1/bir-compliance/final-withholding.service"

jest.mock("@repo/contracts", () => jest.requireActual("../../../packages/contracts/src/app-roles"))
const url = process.env.FWT_TEST_DATABASE_URL
const isolated = url ? describe : describe.skip
isolated("0619-F source-to-return integration (isolated PostgreSQL only)", () => {
	let db: PooledDBClient, fwt: FinalWithholdingService, bir: BirComplianceService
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
	it("generates separate WB and WF amounts, including AP source evidence and idempotent drafts", async () => {
		const wbSource = await journal(wb, "400.00"),
			wfSource = await journal(wf, "1000.00")
		const [invoice] = await db
			.insert(apSupplierInvoices)
			.values({
				companyId: company,
				supplierId: supplier,
				invoiceNo: `FWT-${company}`,
				invoiceDate: new Date("2026-10-10T00:00:00Z"),
				grossAmount: "10000",
				totalAmount: "10000",
				postingStatus: "posted",
				journalEntryId: wfSource.entryId,
			})
			.returning()
		await classify(wbRule, wbSource, "4000")
		await classify(wfRule, wfSource, "10000", invoice!.id)
		const a = await saveGenerated("WB"),
			b = await saveGenerated("WF")
		expect(a.formData.wmf10Amount).toBe("400.00")
		expect(a.formData.wmf20Amount).toBe("0.00")
		expect(b.formData.wmf20Amount).toBe("1000.00")
		expect(b.formData.wmf10Amount).toBe("0.00")
		expect((b.formData.fwtSources as unknown[]).length).toBe(1)
		expect((await saveGenerated("WF")).id).toBe(b.id)
		await expect(classify(wfRule, wfSource)).rejects.toThrow("already been classified")
	})
	it("accepts a same-day Philippine invoice stored on the preceding UTC date", async () => {
		const source = await journal(wf, "1000")
		const [invoice] = await db
			.insert(apSupplierInvoices)
			.values({
				companyId: company,
				supplierId: supplier,
				invoiceNo: `FWT-MANILA-${company}`,
				invoiceDate: new Date("2026-10-09T16:00:00Z"),
				grossAmount: "10000",
				totalAmount: "10000",
				postingStatus: "posted",
				journalEntryId: source.entryId,
			})
			.returning()
		await classify(wfRule, source, "10000", invoice!.id)
		const result = await fwt.generate(request(), actor)
		expect(result.wmf20Amount).toBe("1000.00")
		expect(result.fwtSources[0]?.snapshot).toMatchObject({ invoice: { invoiceDate: "2026-10-10" } })
	})
	it("uses Philippine month boundaries for posted withholding journals", async () => {
		const first = await journal(wf, "1000", "2026-10", false, undefined, "2026-09-30T16:00:00Z")
		const last = await journal(wf, "1000", "2026-10", false, undefined, "2026-10-31T15:59:59Z")
		const next = await journal(wf, "1000", "2026-11", false, undefined, "2026-10-31T16:00:00Z")
		const state = await fwt.state("2026-10", actor)
		expect(state.lines.find(line => line.id === first.lineId)?.date).toBe("2026-10-01")
		expect(state.lines.find(line => line.id === last.lineId)?.date).toBe("2026-10-31")
		expect(state.lines.some(line => line.id === next.lineId)).toBe(false)
		for (const [source, recognitionDate] of [
			[first, "2026-10-01"],
			[last, "2026-10-31"],
		] as const) {
			await fwt.addEvent(
				{
					ruleId: wfRule,
					journalLineId: source.lineId,
					supplierId: supplier,
					taxBase: "10000",
					recognitionDate,
					recognitionBasis: "Synthetic boundary accrual",
					evidenceReference: "E2E-MANILA-BOUNDARY",
					reviewed: true,
				},
				actor
			)
		}
		const result = await fwt.generate(request(), actor)
		expect(result.wmf20Amount).toBe("2000.00")
		expect(result.fwtSources).toHaveLength(2)
	})
	it("blocks missing classification, wrong amounts, other tenants and wrong accounts", async () => {
		const source = await journal(wf, "1000")
		await expect(fwt.generate(request(), actor)).rejects.toThrow("Unclassified")
		await expect(classify(wfRule, source, "20000")).rejects.toThrow("must equal")
		await expect(classify(wbRule, source)).rejects.toThrow("credit")
		await expect(
			fwt.addEvent(
				{
					ruleId: wfRule,
					journalLineId: source.lineId,
					supplierId: supplier,
					taxBase: "10000",
					recognitionDate: "2026-10-10",
					recognitionBasis: "test",
					evidenceReference: "test",
					reviewed: true,
				},
				otherActor
			)
		).rejects.toThrow("No applicable")
	})
	it("requires explicit completeness for nil and excludes unrelated credits", async () => {
		await journal(cash, "999999")
		await expect(
			fwt.generate({ ...request(), completenessConfirmed: false }, actor)
		).rejects.toThrow("confirm")
		const result = await fwt.generate(request(), actor)
		expect(result.taxesWithheld).toBe("no")
		expect(result.wmf20Amount).toBe("0.00")
		await expect(fwt.generate({ ...request(), monthOf: "2026-12" }, actor)).rejects.toThrow(
			"first two"
		)
	})
	it("rejects forged amounts and stale sources before review/export", async () => {
		const source = await journal(wf, "1000")
		await classify(wfRule, source)
		const saved = await saveGenerated()
		await expect(fwt.verify({ ...saved.formData, wmf20Amount: "99" }, actor)).rejects.toThrow(
			"overridden"
		)
		await journal(wf, "500")
		await expect(bir.setFormStatus({ id: saved.id, status: "reviewed" }, actor)).rejects.toThrow(
			"Unclassified"
		)
		await expect(bir.exportForm({ id: saved.id, format: "json" }, actor)).rejects.toThrow(
			"Unclassified"
		)
	})
	it("excludes reversal pairs and requires a fresh replacement classification", async () => {
		const source = await journal(wf, "1000")
		await classify(wfRule, source)
		const old = await fwt.generate(request(), actor)
		await journal(wf, "1000", "2026-10", true, source.entryId)
		const fresh = await fwt.generate(request(), actor)
		expect(fresh.wmf20Amount).toBe("0.00")
		expect(fresh.fwtSourceHash).not.toBe(old.fwtSourceHash)
		await journal(wf, "500")
		await expect(fwt.generate(request(), actor)).rejects.toThrow("Unclassified")
	})
	it("retains immutable originals and applies only verified same-category BIR payments to amendments", async () => {
		const source = await journal(wf, "1000")
		await classify(wfRule, source)
		const saved = await saveGenerated()
		await bir.setFormStatus({ id: saved.id, status: "reviewed" }, actor)
		// Simulate an actual external filing without submitting anything to BIR.
		await db.$client.query(
			"UPDATE bir_form_records SET status='submitted', filed_at=now() WHERE id=$1",
			[saved.id]
		)
		const paid = await journal(wf, "600", "2026-11", true)
		await fwt.addRemittance(
			{
				formId: saved.id,
				journalLineId: paid.lineId,
				basicTax: "600",
				paymentDate: "2026-11-10",
				reference: "SYNTHETIC-BIR-RECEIPT",
				evidenceReference: "synthetic receipt",
				reviewed: true,
			},
			actor
		)
		const amended = await saveGenerated("WF", saved.id)
		expect(amended.formData.previouslyRemittedAmount).toBe("600.00")
		expect(amended.formData.amendedForm).toBe("yes")
		expect((await bir.getForm(saved.id, actor)).formData.previouslyRemittedAmount).toBe("0.00")
		await expect(fwt.generate(request("WB", saved.id), actor)).rejects.toThrow(
			"same month and category"
		)
	})
	it("rejects duplicate allocations across distinct journals for the same invoice", async () => {
		const a = await journal(wf, "1000"),
			b = await journal(wf, "1000")
		const [invoice] = await db
			.insert(apSupplierInvoices)
			.values({
				companyId: company,
				supplierId: supplier,
				invoiceNo: company,
				invoiceDate: new Date("2026-10-10T00:00:00Z"),
				grossAmount: "10000",
				totalAmount: "10000",
				postingStatus: "posted",
				journalEntryId: a.entryId,
			})
			.returning()
		await classify(wfRule, a, "10000", invoice!.id)
		await expect(classify(wfRule, b, "10000", invoice!.id)).rejects.toThrow("already allocated")
	})
	it("does not silently move a later reversal into the original withholding month", async () => {
		const source = await journal(wf, "1000")
		await classify(wfRule, source)
		await journal(wf, "1000", "2026-11", true, source.entryId)
		await expect(fwt.generate(request(), actor)).rejects.toThrow("another month")
	})
	it("preserves a voided return and regenerates a distinct draft", async () => {
		const source = await journal(wf, "1000")
		await classify(wfRule, source)
		const saved = await saveGenerated()
		await bir.setFormStatus({ id: saved.id, status: "voided" }, actor)
		const fresh = await saveGenerated()
		expect(fresh.id).not.toBe(saved.id)
		expect(fresh.formNumber).not.toBe(saved.formNumber)
		expect((await saveGenerated()).id).toBe(fresh.id)
		expect((await bir.getForm(saved.id, actor)).status).toBe("voided")
	})
	it("enforces one classification during concurrent requests", async () => {
		const source = await journal(wf, "1000")
		const results = await Promise.allSettled([classify(wfRule, source), classify(wfRule, source)])
		expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1)
		expect((await fwt.generate(request(), actor)).wmf20Amount).toBe("1000.00")
	})
})
