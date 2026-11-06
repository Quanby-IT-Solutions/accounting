import { randomInt, randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { eq } from "drizzle-orm"

import { AF_STREAMS, afQuarter, AfReviewSchema, type AfReview } from "@repo/contracts/bir-1604f"
import { createDBClient, type PooledDBClient } from "@repo/db/client"
import {
	birFormRecords,
	companies,
	financeChartAccounts,
	glJournalEntries,
	glJournalEntryLines,
	suppliers,
	users,
} from "@repo/db/schema"

import { AnnualWithholdingService } from "@/modules/v1/bir-compliance/annual-withholding.service"
import { BirComplianceService } from "@/modules/v1/bir-compliance/bir-compliance.service"
import { FinalWithholdingService } from "@/modules/v1/bir-compliance/final-withholding.service"

jest.mock("@repo/contracts", () => jest.requireActual("../../../packages/contracts/src/app-roles"))
const url = process.env.FWT_TEST_DATABASE_URL
const isolated = url ? describe : describe.skip
isolated("1604-F annual source-to-return integration (isolated PostgreSQL only)", () => {
	let db: PooledDBClient,
		fwt: FinalWithholdingService,
		bir: BirComplianceService,
		annual: AnnualWithholdingService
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
		annual = new AnnualWithholdingService()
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
					id: "annual",
					taxType: "Final Withholding Tax",
					formType: "1604-F",
					filingFrequency: "Annual",
					filingStartDate: "2026-01-01",
					filingDueDate: "",
				},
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
	async function review(): Promise<AfReview> {
		const state = await annual.state(2026, actor)
		return AfReviewSchema.parse({
			payees: state.events.length
				? [
						{
							supplierId: supplier,
							identity: {
								tin: "123456789",
								branchCode: "00000",
								status: "A",
								lastName: "TEST",
								firstName: "PAYEE",
								address: "Test address",
								evidenceReference: "Synthetic reviewed identity",
							},
						},
					]
				: [],
			events: state.events.map(e => ({
				eventId: e.id,
				eventHash: e.eventHash,
				destination: e.snapshot.rule.category === "WB" ? "1602Q" : "1601-FQ",
				treatment: "regular",
				legalBasis: "Synthetic test rule",
			})),
			quarters: AF_STREAMS.flatMap(stream =>
				[1, 2, 3, 4].map(quarter => {
					const rows = state.events.filter(
						e =>
							afQuarter(e.recognitionDate) === quarter &&
							(e.snapshot.rule.category === "WB" ? "1602Q" : "1601-FQ") === stream
					)
					return {
						stream,
						quarter,
						status: rows.length ? "complete" : "nil",
						returnTax: rows.reduce((sum, e) => sum + Number(e.taxWithheld), 0).toFixed(2),
						evidenceReference: "Synthetic source reconciliation",
						returnReference: "Synthetic quarter workpaper",
						differenceExplanation: "Unremitted synthetic tax; no BIR filing",
						penaltiesConfirmed: true,
					}
				})
			),
			completenessConfirmed: true,
			remittancePresentationConfirmed: true,
		})
	}
	async function generate(afReview = undefined as AfReview | undefined) {
		return bir.prefillForm(
			{
				formType: "1604-F",
				periodStart: "2026-01-01",
				periodEnd: "2026-12-31",
				afReview: afReview ?? (await review()),
			},
			actor
		)
	}
	async function save(data: Record<string, unknown>, id?: number) {
		return bir.saveForm(
			{
				id,
				formType: "1604-F",
				filingYear: 2026,
				periodStart: "2026-01-01",
				periodEnd: "2026-12-31",
				templatePath: "/bir-forms/1604-F.pdf",
				status: "generated",
				formData: data,
			},
			actor
		)
	}
	it("generates, saves idempotently and exports native income without counting supplier cash as BIR remittance", async () => {
		await classify(wfRule, await journal(wf, "1000.00"))
		await classify(wbRule, await journal(wb, "400.00"), "4000")
		await journal(cash, "5000.00", "2026-10", true)
		const result = await generate()
		expect(result.formData.schedule4).toHaveLength(2)
		expect((result.formData.schedule1 as any[])[3].taxesWithheld).toBe("0.00")
		const saved = await save(result.formData)
		expect((await save(result.formData)).id).toBe(saved.id)
		await expect(bir.exportForm({ id: saved.id, format: "json" }, actor)).resolves.toBeDefined()
		await expect(save({ ...result.formData, schedule4: [] }, saved.id)).rejects.toThrow(
			"cannot be overridden"
		)
		await expect(save({ year: "2026" }, saved.id)).rejects.toThrow()
		await expect(
			bir.saveForm(
				{
					id: saved.id,
					formType: "1604-F",
					filingYear: 2026,
					periodStart: "2026-01-01",
					periodEnd: "2026-12-31",
					templatePath: saved.templatePath,
					formData: result.formData,
					status: "reviewed",
				},
				actor
			)
		).rejects.toThrow("Confirm")
		await expect(
			bir.saveForm(
				{
					formType: "1604-F",
					filingYear: 2027,
					periodStart: "2027-01-01",
					periodEnd: "2027-12-31",
					templatePath: saved.templatePath,
					formData: result.formData,
					status: "generated",
				},
				actor
			)
		).rejects.toThrow("calendar-year")
		await expect(bir.setFormStatus({ id: saved.id, status: "submitted" }, actor)).rejects.toThrow()
	})
	it("ignores export metadata but detects changed quarterly control data", async () => {
		const event = await classify(wfRule, await journal(wf, "1000.00"))
		const [quarter] = await db
			.insert(birFormRecords)
			.values({
				companyId: company,
				formType: "1601-FQ",
				formNumber: `${company}-FQ`,
				formVersion: "September 2020",
				filingYear: 2026,
				status: "reviewed",
				taxpayerTin: "123456789",
				taxpayerName: "Fixture",
				templatePath: "/test.pdf",
				formData: {
					fqVersion: 1,
					quarter: "4",
					regularTaxRows: [{ taxWithheld: "1000.00" }],
					fqSources: [{ eventId: event.id }],
				},
			})
			.returning()
		const r = await review()
		r.quarters.find(q => q.stream === "1601-FQ" && q.quarter === 4)!.returnId = quarter!.id
		const result = await generate(r)
		await db
			.update(birFormRecords)
			.set({ outputPath: "exported.json", updatedAt: new Date() })
			.where(eq(birFormRecords.id, quarter!.id))
		await expect(annual.verify(result.formData, actor)).resolves.toBeDefined()
		await db
			.update(birFormRecords)
			.set({ formData: { ...quarter!.formData, regularTaxRows: [{ taxWithheld: "999.00" }] } })
			.where(eq(birFormRecords.id, quarter!.id))
		await expect(annual.verify(result.formData, actor)).rejects.toThrow("control amount")
	})
	it("combines registered monthly and extra quarterly payments once and keeps penalties separate", async () => {
		await classify(wfRule, await journal(wf, "1000.00"))
		const prefill = await bir.prefillForm(
			{
				formType: "0619-F",
				periodStart: "2026-10-01",
				periodEnd: "2026-10-31",
				fwtCategory: "WF",
				completenessConfirmed: true,
			},
			actor
		)
		const monthly = await bir.saveForm(
			{
				formType: "0619-F",
				filingYear: 2026,
				periodStart: "2026-10-01",
				periodEnd: "2026-10-31",
				templatePath: "/test.pdf",
				status: "generated",
				formData: prefill.formData,
			},
			actor
		)
		// Simulated filing is confined to the guarded, isolated test database.
		await db
			.update(birFormRecords)
			.set({ status: "submitted" })
			.where(eq(birFormRecords.id, monthly.id))
		const p = await journal(wf, "600.00", "2026-11", true)
		const cashLines = await db
			.select()
			.from(glJournalEntryLines)
			.where(eq(glJournalEntryLines.entryId, p.entryId))
		await db
			.update(glJournalEntryLines)
			.set({ creditAmount: "610.00" })
			.where(eq(glJournalEntryLines.id, cashLines.find(l => l.accountId === cash)!.id))
		const [penalty] = await db
			.insert(glJournalEntryLines)
			.values({
				entryId: p.entryId,
				lineNo: 3,
				accountId: cash,
				debitAmount: "10.00",
				creditAmount: "0.00",
			})
			.returning()
		await fwt.addRemittance(
			{
				formId: monthly.id,
				journalLineId: p.lineId,
				basicTax: "600.00",
				paymentDate: "2026-11-10",
				reference: "TEST-MONTH",
				evidenceReference: "Synthetic receipt",
				reviewed: true,
			},
			actor
		)
		const balance = await journal(wf, "400.00", "2027-01", true),
			r = await review()
		r.payments = [
			{
				journalLineId: p.lineId,
				penaltyJournalLineId: penalty!.id,
				stream: "1601-FQ",
				quarter: 4,
				reference: "TEST-MONTH",
				evidenceReference: "Synthetic penalty proof",
			},
			{
				journalLineId: balance.lineId,
				stream: "1601-FQ",
				quarter: 4,
				reference: "TEST-BALANCE",
				evidenceReference: "Synthetic receipt",
			},
		]
		const result = await generate(r)
		expect(result.formData.afPayments).toHaveLength(2)
		expect(
			(result.formData.schedule1 as { taxesWithheld: string; penalties: string }[])[3]
		).toMatchObject({ taxesWithheld: "1000.00", penalties: "10.00" })
		await db
			.update(birFormRecords)
			.set({ status: "reviewed" })
			.where(eq(birFormRecords.id, monthly.id))
		await expect(generate(r)).rejects.toThrow("unfiled")
	})
	it("blocks unclassified credits, stale posted sources and unrelated company reviews", async () => {
		const source = await journal(wf, "1000.00")
		await expect(generate()).rejects.toThrow("Unclassified")
		await classify(wfRule, source)
		const result = await generate()
		await expect(annual.generate({ ...result.formData }, otherActor)).rejects.toThrow()
		await db
			.update(glJournalEntryLines)
			.set({ creditAmount: "999.00" })
			.where(eq(glJournalEntryLines.id, source.lineId))
		await expect(annual.verify(result.formData, actor)).rejects.toThrow("changed")
	})
	it("requires every liability debit to be allocated or explicitly excluded and detects payee changes", async () => {
		await classify(wfRule, await journal(wf, "1000.00"))
		const payment = await journal(wf, "300.00", "2026-10", true)
		await expect(generate()).rejects.toThrow("Unallocated")
		const r = await review()
		r.debitExclusions.push({
			journalLineId: payment.lineId,
			reason: "other_year",
			explanation: "Synthetic prior year settlement",
			evidenceReference: "Test reconciliation",
		})
		const result = await generate(r)
		expect(result.formData.afExcluded).toHaveLength(1)
		await db.update(suppliers).set({ name: "Changed legal name" }).where(eq(suppliers.id, supplier))
		await expect(annual.verify(result.formData, actor)).rejects.toThrow("sources changed")
	})
	it("includes posted extra BIR payments and rejects duplicate, excluded and supplier payment allocation", async () => {
		await classify(wfRule, await journal(wf, "1000.00"))
		const p = await journal(wf, "1000.00", "2027-01", true),
			r = await review()
		r.payments.push({
			journalLineId: p.lineId,
			stream: "1601-FQ",
			quarter: 4,
			reference: "TEST-BIR",
			evidenceReference: "Synthetic receipt",
		})
		const result = await generate(r)
		expect((result.formData.schedule1 as any[])[3]).toMatchObject({
			taxesWithheld: "1000.00",
			dateOfRemittance: "2027-01-10",
		})
		r.payments.push(r.payments[0]!)
		await expect(generate(r)).rejects.toThrow("Duplicate")
		r.payments = [
			{
				...r.payments[0]!,
				journalLineId: (await journal(cash, "1000.00", "2027-01", true)).lineId,
			},
		]
		await expect(generate(r)).rejects.toThrow("not a supplier payment")
	})
	it("handles same-year reversals and refuses cross-year reversal netting", async () => {
		const source = await journal(wf, "1000.00")
		await classify(wfRule, source)
		await journal(wf, "1000.00", "2026-12", true, source.entryId)
		const r = await review()
		r.quarters.find(q => q.stream === "1601-FQ" && q.quarter === 4)!.status = "nil"
		r.quarters.find(q => q.stream === "1601-FQ" && q.quarter === 4)!.returnTax = "0.00"
		expect((await generate(r)).formData.schedule4).toHaveLength(0)
		const source2 = await journal(wf, "2000.00")
		await classify(wfRule, source2, "20000")
		await journal(wf, "2000.00", "2027-01", true, source2.entryId)
		await expect(generate()).rejects.toThrow("crosses years")
	})
	it("prevents branch-scoped generation and freezes annual sources after adding a native event", async () => {
		await classify(wfRule, await journal(wf, "1000.00"))
		const result = await generate()
		await expect(
			bir.prefillForm(
				{
					formType: "1604-F",
					periodStart: "2026-01-01",
					periodEnd: "2026-12-31",
					branchId: 999,
					afReview: await review(),
				},
				actor
			)
		).rejects.toThrow()
		await classify(wfRule, await journal(wf, "2000.00"), "20000")
		await expect(annual.verify(result.formData, actor)).rejects.toThrow("annual classification")
	})
})
