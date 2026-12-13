import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { and, asc, desc, eq, gte, ilike, inArray, lt, or, sql } from "drizzle-orm"

import { ledgerReportColumns } from "@repo/contracts/src/report-layout"
import { createDBClient } from "@repo/db/client"
import {
	auditLogs,
	branches,
	chartOfAccounts,
	companies,
	customers,
	financeChartAccounts,
	glCurrencies,
	glJournalEntries,
	glJournalEntryLines,
	glPeriods,
	looseleafSourceDocuments,
	posTerminals,
	systemProviderProfile,
	users,
} from "@repo/db/schema"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { publicCompanyTin } from "@/common/company/company-identity"
import { buildAccountingForm, type AccountingForm } from "@/common/documents/accounting-form"
import {
	normalizeProviderSoftwareName,
	SOFTWARE_NAME,
} from "@/common/provider/system-provider-profile"
import { reportCsv } from "@/common/reporting/spreadsheet-csv"
import {
	assertPlatformAdministrator,
	canWriteCompanyAccounting,
	requireCompanyActor,
} from "@/common/security/actor-policy"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"
import { derivePostingPeriod } from "@/modules/v1/accounting-engine/canonical-posting.rules"
import { businessDateKey, businessTimestamp } from "@/modules/v1/sales-controls/business-day"

import { generalJournalScope } from "./general-journal-scope"
import { buildLedgerBook, type LedgerBookLine } from "./ledger-book"

type ChartAccountOutput = V1Outputs["glChartAccounts"]["list"][number]
type ChartAccountListInput = NonNullable<V1Inputs["glChartAccounts"]["list"]>
type ChartAccountCreateInput = V1Inputs["glChartAccounts"]["create"]
type ChartAccountUpdateInput = V1Inputs["glChartAccounts"]["update"]

type JournalEntryOutput = V1Outputs["glJournalEntries"]["list"][number]
type JournalEntryListInput = NonNullable<V1Inputs["glJournalEntries"]["list"]>
type JournalEntryCreateInput = V1Inputs["glJournalEntries"]["create"]
type JournalEntryUpdateInput = V1Inputs["glJournalEntries"]["update"]
type JournalEntryLineInput = JournalEntryCreateInput["lines"][number]

type PeriodOutput = V1Outputs["glPeriods"]["list"][number]
type PeriodListInput = NonNullable<V1Inputs["glPeriods"]["list"]>
type PeriodCreateInput = V1Inputs["glPeriods"]["create"]

type CurrencyOutput = V1Outputs["glCurrencies"]["list"][number]
type CurrencyListInput = NonNullable<V1Inputs["glCurrencies"]["list"]>
type CurrencyCreateInput = V1Inputs["glCurrencies"]["create"]
type CurrencyUpdateInput = V1Inputs["glCurrencies"]["update"]

type AccountBalanceTrendOutput = V1Outputs["glAccountBalances"]["trend"][number]
type AccountBalanceTrendInput = NonNullable<V1Inputs["glAccountBalances"]["trend"]>

type AccountLedgerOutput = V1Outputs["glAccountBalances"]["ledger"]
type AccountLedgerInput = V1Inputs["glAccountBalances"]["ledger"]
type AccountBookInput = V1Inputs["glAccountBalances"]["book"]
type LedgerLineOutput = AccountLedgerOutput["lines"][number]
type SourceTrace = LedgerLineOutput["source"]
type LedgerReadResult = {
	ledger: AccountLedgerOutput
	periodByEntry: Map<number, string>
}

type LedgerExportOutput = V1Outputs["glLedger"]["export"]
type LedgerExportInput = V1Inputs["glLedger"]["export"]

type ChartAccountRow = typeof financeChartAccounts.$inferSelect
type JournalEntryRow = typeof glJournalEntries.$inferSelect
type PeriodRow = typeof glPeriods.$inferSelect
type CurrencyRow = typeof glCurrencies.$inferSelect

type HydratedJournalLineRow = {
	id: number
	entryId: number
	lineNo: number
	accountId: number | null
	accountCode: string | null
	accountTitle: string | null
	classification: string | null
	debitAmount: string
	creditAmount: string
	currencyAmount: string
	remarks: string | null
}

type NormalizedJournalLine = {
	accountId: number
	debitAmount: string
	creditAmount: string
	currencyAmount: string
	remarks: string | null
}

type DimensionNameMaps = {
	branches: Map<number, string>
	terminals: Map<number, string>
	customers: Map<number, string>
	suppliers: Map<number, string>
}

type DimensionRefs = {
	branchId: number | null
	terminalId: number | null
	customerId: number | null
	supplierId: number | null
}

type SourceTraceRow = DimensionRefs & {
	sourceModule: string | null
	sourceDocumentType: string | null
	sourceDocumentId: string | null
	sourceReference: string | null
}

function printTaxRegistration(company: {
	tin: string
	branchCode: string
	businessTaxRegime: (typeof companies.$inferSelect)["businessTaxRegime"]
}) {
	const tin = publicCompanyTin(company.tin).match(/^(\d{3})-?(\d{3})-?(\d{3})(?:-?(\d{3,5}))?$/)
	if (!tin) return undefined
	const configuredBranch = company.branchCode.trim()
	const branchCode = /^\d{3,5}$/.test(configuredBranch) ? configuredBranch : (tin[4] ?? "")
	const branch = branchCode.length === 3 ? branchCode.padStart(5, "0") : branchCode
	const number = [...tin.slice(1, 4), branch].filter(Boolean).join("-")
	if (company.businessTaxRegime === "vat") return `VAT REG TIN ${number}`
	if (company.businessTaxRegime === "non_vat") return `NON-VAT REG TIN ${number}`
	return `TIN ${number}`
}

function printSoftware(company: { softwareName: string | null; softwareVersion: string | null }) {
	const name = normalizeProviderSoftwareName(company.softwareName?.trim() || SOFTWARE_NAME)
	const version =
		process.env.APP_VERSION?.trim() ||
		company.softwareVersion?.trim() ||
		process.env.npm_package_version?.trim()
	return version ? `${name}, version ${version}` : name
}

function bookPdfAmount(amount: string) {
	return amount.replace(/\B(?=(\d{3})+\.)/g, ",")
}

function bookPdfLine(line?: LedgerBookLine) {
	return line
		? [line.dateLabel, line.particular, line.ref, bookPdfAmount(line.amount)]
		: ["", "", "", ""]
}

@Injectable()
export class GeneralLedgerService {
	private readonly db = createDBClient()

	private readPrintOrganization(companyId: string) {
		return this.db
			.select({
				name: companies.legalName,
				address: companies.businessAddress,
				tin: companies.tin,
				branchCode: companies.branchCode,
				businessTaxRegime: companies.businessTaxRegime,
				softwareName: systemProviderProfile.softwareName,
				softwareVersion: systemProviderProfile.softwareVersion,
			})
			.from(companies)
			.leftJoin(
				systemProviderProfile,
				and(eq(systemProviderProfile.id, "quanby"), eq(systemProviderProfile.isPlaceholder, false))
			)
			.where(eq(companies.id, companyId))
	}

	async accountBookPdf(input: AccountBookInput, actorId: string) {
		const companyId = await this.resolveUserCompanyId(actorId)
		const [sections, [company], [actor]] = await Promise.all([
			this.readCompanyAccountBook(input, companyId),
			this.readPrintOrganization(companyId),
			this.db.select({ name: users.name }).from(users).where(eq(users.id, actorId)).limit(1),
		])
		if (!company) throw new NotFoundException("Organization not found.")
		const rows: AccountingForm["rows"] = []
		for (const section of sections) {
			rows.push({ heading: `${section.accountCode} - ${section.accountName}` })
			const lineCount = Math.max(section.debitLines.length, section.creditLines.length)
			for (let index = 0; index < lineCount; index++) {
				rows.push([
					...bookPdfLine(section.debitLines[index]),
					...bookPdfLine(section.creditLines[index]),
				])
			}
			rows.push([
				"",
				"Debit total",
				"",
				bookPdfAmount(section.debitTotal),
				"",
				"Credit total",
				"",
				bookPdfAmount(section.creditTotal),
			])
			const ending = [
				section.endingDateLabel,
				"Ending balance",
				"",
				bookPdfAmount(section.endingBalance),
			]
			const blank = bookPdfLine()
			rows.push(section.endingSide === "debit" ? [...ending, ...blank] : [...blank, ...ending])
		}
		if (!rows.length) rows.push({ heading: "No accounts match the selected filters." })
		const month = input.month ? `-${String(input.month).padStart(2, "0")}` : ""
		const accountRange =
			input.accountFrom || input.accountTo
				? `${input.accountFrom ?? "First account"} to ${input.accountTo ?? "Last account"}`
				: undefined
		return buildAccountingForm({
			title: "General Ledger",
			organization: company.name,
			address: company.address,
			registration: printTaxRegistration(company),
			layout: "landscape",
			fields: [
				["Period", `${input.year}${month}`],
				["Account", input.accountCode ?? accountRange ?? "All accounts"],
				["Search", input.search],
				["Currency", "PHP"],
				["Software", printSoftware(company)],
				["Generated by", actor?.name ? `${actor.name} (${actorId})` : actorId],
				["Generated at", businessTimestamp(new Date())],
			],
			columns: [
				{ label: "Date", width: 54 },
				{ label: "Debit particulars", width: 211 },
				{ label: "Ref.", width: 30 },
				{ label: "Debit", width: 85, right: true },
				{ label: "Date", width: 54 },
				{ label: "Credit particulars", width: 211 },
				{ label: "Ref.", width: 30 },
				{ label: "Credit", width: 85, right: true },
			],
			rows,
		})
	}

	async generalJournalPdf(actorId: string, search?: string) {
		const companyId = await this.resolveUserCompanyId(actorId)
		const [entries, [company]] = await Promise.all([
			this.listJournalEntries({ journalScope: "manual", search }, actorId),
			this.db
				.select({ name: companies.legalName, address: companies.businessAddress })
				.from(companies)
				.where(eq(companies.id, companyId)),
		])
		if (!company) throw new NotFoundException("Organization not found.")
		const journal = entries
			.filter(entry => entry.status === "Posted" || entry.status === "Reversed")
			.reverse()
		const rows = journal.flatMap(entry =>
			entry.lines.map(line => [
				entry.entryDate,
				entry.referenceNo,
				`${line.accountCode} ${line.accountTitle}`,
				[entry.description, line.remarks].filter(Boolean).join("\n"),
				line.debitAmount,
				line.creditAmount,
			])
		)
		return buildAccountingForm({
			title: "General Journal",
			organization: company.name,
			address: company.address,
			fields: [
				["Entries", String(journal.length)],
				["Currency", "PHP (base ledger amounts)"],
				["Search", search],
			],
			columns: [
				{ label: "Date", width: 65 },
				{ label: "JEV No.", width: 80 },
				{ label: "Account", width: 125 },
				{ label: "Particulars", width: 105 },
				{ label: "Debit", width: 70, right: true },
				{ label: "Credit", width: 70, right: true },
			],
			rows,
			closingFields: [["Certified correct by", "______________________________"]],
		})
	}

	async journalVoucherPdf(id: number, actorId: string) {
		const generatedAt = new Date()
		const companyId = await this.resolveUserCompanyId(actorId)
		const [row] = await this.db
			.select()
			.from(glJournalEntries)
			.where(and(eq(glJournalEntries.id, id), eq(glJournalEntries.companyId, companyId)))
			.limit(1)
		if (!row) throw new NotFoundException(`Journal entry #${id} not found.`)
		const peopleIds = [
			...new Set([actorId, row.preparerId ?? row.createdById, row.reviewerId, row.postedById]),
		].filter((person): person is string => Boolean(person))
		const [[entry], [company], people] = await Promise.all([
			this.hydrateJournalEntries([row]),
			this.readPrintOrganization(companyId),
			this.db
				.select({ id: users.id, name: users.name })
				.from(users)
				.where(inArray(users.id, peopleIds)),
		])
		if (!entry || !company) throw new NotFoundException(`Journal entry #${id} not found.`)
		const names = new Map(people.map(person => [person.id, person.name]))
		const signerName = (signer: string | null) => (signer ? names.get(signer) : undefined)
		const generatorName = names.get(actorId)
		const posted = entry.status === "Posted" || entry.status === "Reversed"
		return buildAccountingForm({
			title: "Journal Entry Voucher",
			organization: company.name,
			address: company.address,
			registration: printTaxRegistration(company),
			status: entry.status.toUpperCase(),
			fields: [
				["JEV number", entry.referenceNo],
				["Entry date", entry.entryDate],
				["Voucher created", businessTimestamp(row.createdAt)],
				["Accounting period", `${entry.period} / ${entry.fiscalYear}`],
				["Currency", entry.currencyCode ?? "PHP"],
				["Branch", entry.source.branchName],
				["Supporting document", entry.source.sourceReference ?? entry.source.sourceDocumentId],
				["Explanation", entry.sourceDescription || entry.description],
				["Reverses journal entry", entry.reversedEntryId?.toString()],
			],
			columns: [
				{ label: "Account code", width: 90 },
				{ label: "Account title and explanation", width: 203 },
				{ label: "Posted", width: 42 },
				{ label: "Debit", width: 90, right: true },
				{ label: "Credit", width: 90, right: true },
			],
			rows: [
				...entry.lines.map(line => [
					line.accountCode,
					[line.accountTitle, line.remarks].filter(Boolean).join("\n"),
					posted ? "Yes" : "No",
					line.debitAmount,
					line.creditAmount,
				]),
				["", "Totals", "", entry.totalDebit, entry.totalCredit],
			],
			closingFields: [
				["Notes", entry.notes],
				["Posted by", row.postedAt ? signerName(row.postedById) : null],
				["Posted on", row.postedAt ? businessTimestamp(row.postedAt) : null],
				["Software", printSoftware(company)],
				["Generated by", generatorName ? `${generatorName} (${actorId})` : actorId],
				["Generated at", businessTimestamp(generatedAt)],
			],
			signatures: [
				{ label: "Prepared by", name: signerName(row.preparerId ?? row.createdById) },
				{ label: "Certified Correct", name: signerName(row.reviewerId) },
			],
		})
	}

	async listChartAccounts(
		input: ChartAccountListInput,
		actorId: string
	): Promise<ChartAccountOutput[]> {
		const companyId = await this.resolveUserCompanyId(actorId)
		await this.syncFinanceChartAccountsFromPrimaryChart(companyId)

		const conditions = [
			input.search?.trim()
				? or(
						ilike(chartOfAccounts.accountCode, `%${input.search.trim()}%`),
						ilike(chartOfAccounts.accountName, `%${input.search.trim()}%`),
						ilike(sql`${chartOfAccounts.accountType}::text`, `%${input.search.trim()}%`)
					)
				: undefined,
			input.isActive === undefined ? undefined : eq(chartOfAccounts.isActive, input.isActive),
			eq(chartOfAccounts.isPostingAccount, true),
			eq(chartOfAccounts.companyId, companyId),
		].filter(Boolean)

		const query = this.db
			.select({
				id: financeChartAccounts.id,
				accountCode: chartOfAccounts.accountCode,
				accountName: chartOfAccounts.accountName,
				accountType: chartOfAccounts.accountType,
				normalBalance: chartOfAccounts.normalBalance,
				isActive: chartOfAccounts.isActive,
				createdAt: chartOfAccounts.createdAt,
				updatedAt: chartOfAccounts.updatedAt,
				title: financeChartAccounts.title,
			})
			.from(chartOfAccounts)
			.innerJoin(
				financeChartAccounts,
				eq(financeChartAccounts.accountCode, chartOfAccounts.accountCode)
			)
		const rows =
			conditions.length > 0
				? await query.where(and(...conditions)).orderBy(asc(chartOfAccounts.accountCode))
				: await query.orderBy(asc(chartOfAccounts.accountCode))

		return rows
			.map(row => ({
				id: row.id,
				accountCode: row.accountCode,
				accountName: row.accountName,
				title: row.accountName,
				classification: this.mapPrimaryAccountType(row.accountType),
				normalBalance: row.normalBalance,
				isActive: row.isActive,
				createdAt: row.createdAt.toISOString(),
				updatedAt: row.updatedAt.toISOString(),
			}))
			.filter(account =>
				input.classification ? account.classification === input.classification : true
			)
	}

	async createChartAccount(
		input: ChartAccountCreateInput,
		actorId: string
	): Promise<ChartAccountOutput> {
		await assertPlatformAdministrator(actorId)
		const accountCode = input.accountCode.trim().toUpperCase()
		const [existing] = await this.db
			.select({ id: financeChartAccounts.id })
			.from(financeChartAccounts)
			.where(eq(financeChartAccounts.accountCode, accountCode))
			.limit(1)

		if (existing) {
			throw new ConflictException(`Chart account ${accountCode} already exists.`)
		}

		const [created] = await this.db
			.insert(financeChartAccounts)
			.values({
				accountCode,
				title: input.title.trim(),
				classification: input.classification,
				normalBalance: input.normalBalance ?? null,
				isActive: input.isActive ?? true,
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) throw new ConflictException("Failed to create chart account.")
		return this.mapChartAccount(created)
	}

	async updateChartAccount(
		input: ChartAccountUpdateInput,
		actorId: string
	): Promise<ChartAccountOutput> {
		await assertPlatformAdministrator(actorId)
		const existing = await this.getChartAccountRow(input.id)
		const nextAccountCode = input.accountCode?.trim().toUpperCase() ?? existing.accountCode

		if (nextAccountCode !== existing.accountCode) {
			const [duplicate] = await this.db
				.select({ id: financeChartAccounts.id })
				.from(financeChartAccounts)
				.where(eq(financeChartAccounts.accountCode, nextAccountCode))
				.limit(1)

			if (duplicate) {
				throw new ConflictException(`Chart account ${nextAccountCode} already exists.`)
			}
		}

		const [updated] = await this.db
			.update(financeChartAccounts)
			.set({
				accountCode: nextAccountCode,
				title: input.title?.trim() ?? existing.title,
				classification: input.classification ?? existing.classification,
				normalBalance: input.normalBalance ?? existing.normalBalance,
				isActive: input.isActive ?? existing.isActive,
				updatedAt: new Date(),
			})
			.where(eq(financeChartAccounts.id, input.id))
			.returning()

		if (!updated) throw new NotFoundException(`Chart account #${input.id} not found.`)
		return this.mapChartAccount(updated)
	}

	async deactivateChartAccount(id: number, actorId: string): Promise<ChartAccountOutput> {
		await assertPlatformAdministrator(actorId)
		const existing = await this.getChartAccountRow(id)
		if (!existing.isActive) return this.mapChartAccount(existing)

		const [updated] = await this.db
			.update(financeChartAccounts)
			.set({ isActive: false, updatedAt: new Date() })
			.where(eq(financeChartAccounts.id, id))
			.returning()

		if (!updated) throw new NotFoundException(`Chart account #${id} not found.`)
		return this.mapChartAccount(updated)
	}

	async listJournalEntries(
		input: JournalEntryListInput,
		actorId: string
	): Promise<JournalEntryOutput[]> {
		const companyId = await this.resolveUserCompanyId(actorId)
		const periodFilter = input.periodId ? await this.getPeriodRow(input.periodId) : null
		if (periodFilter?.companyId && periodFilter.companyId !== companyId)
			throw new BadRequestException(
				"The selected period is outside the authenticated company workspace."
			)
		const conditions = [
			eq(glJournalEntries.companyId, companyId),
			input.journalScope === "manual" || input.journalScope === "general"
				? generalJournalScope()
				: undefined,
			input.status ? eq(glJournalEntries.status, input.status) : undefined,
			input.fiscalYear ? eq(glJournalEntries.fiscalYear, input.fiscalYear) : undefined,
			periodFilter ? eq(glJournalEntries.period, periodFilter.label) : undefined,
			input.dateFrom
				? gte(glJournalEntries.entryDate, this.parseFilterDate(input.dateFrom))
				: undefined,
			input.dateTo
				? lt(glJournalEntries.entryDate, this.parseFilterDate(input.dateTo, true))
				: undefined,
			input.sourceModule ? eq(glJournalEntries.sourceModule, input.sourceModule) : undefined,
			input.branchId ? eq(glJournalEntries.branchId, input.branchId) : undefined,
			input.terminalId ? eq(glJournalEntries.terminalId, input.terminalId) : undefined,
			input.customerId ? eq(glJournalEntries.customerId, input.customerId) : undefined,
			input.supplierId ? eq(glJournalEntries.supplierId, input.supplierId) : undefined,
		].filter(Boolean)

		// account filter lives on lines; resolve the matching entry ids first.
		if (input.accountId) {
			const entryIdRows = await this.db
				.selectDistinct({ entryId: glJournalEntryLines.entryId })
				.from(glJournalEntryLines)
				.where(eq(glJournalEntryLines.accountId, input.accountId))
			const entryIds = entryIdRows.map(row => row.entryId)
			if (entryIds.length === 0) return []
			conditions.push(inArray(glJournalEntries.id, entryIds))
		}

		const query = this.db.select().from(glJournalEntries)
		const rows =
			conditions.length > 0
				? await query
						.where(and(...conditions))
						.orderBy(desc(glJournalEntries.entryDate), desc(glJournalEntries.id))
				: await query.orderBy(desc(glJournalEntries.entryDate), desc(glJournalEntries.id))

		const hydrated = await this.hydrateJournalEntries(rows)
		const search = input.search?.trim().toLowerCase()
		if (!search) return hydrated

		return hydrated.filter(entry => {
			const haystack = [
				entry.referenceNo,
				entry.description,
				entry.sourceDescription ?? "",
				entry.period,
				entry.currencyCode ?? "",
				entry.currencyName ?? "",
				entry.status,
				...entry.lines.flatMap((line: { accountCode: any; accountTitle: any; remarks: any }) => [
					line.accountCode,
					line.accountTitle,
					line.remarks ?? "",
				]),
			]
				.join(" ")
				.toLowerCase()

			return haystack.includes(search)
		})
	}

	async createJournalEntry(
		input: JournalEntryCreateInput,
		_actorRole?: string
	): Promise<JournalEntryOutput> {
		const actor = await requireCompanyActor(input.createdById)
		if (!canWriteCompanyAccounting(actor))
			throw new ForbiddenException("Company accounting access is required for manual journals.")
		this.assertManualSource(input.source)

		const period = await this.getPeriodRow(input.periodId)
		const companyId = await this.resolveUserCompanyId(input.createdById)
		if (period.companyId && period.companyId !== companyId) {
			throw new BadRequestException("The selected period is outside the active company workspace.")
		}
		const currency = await this.getCurrencyRow(input.currencyCode)
		const normalizedLines = await this.normalizeJournalLines(
			input.lines,
			currency.exchangeRateToPhp,
			companyId
		)
		this.ensureBalanced(normalizedLines)
		await this.assertSourceDimensions(input.source, companyId)
		const sourceDocument = await this.resolveLooseleafSourceDocument(input.source, companyId)

		const referenceNo = await this.generateJournalReference(period.fiscalYear)
		const now = new Date()

		const createdId = await this.db.transaction(async tx => {
			const [created] = await tx
				.insert(glJournalEntries)
				.values({
					companyId,
					entryDate: this.parseDate(input.entryDate),
					description: input.description.trim(),
					referenceNo,
					period: period.label,
					currencyCode: currency.currencyCode,
					exchangeRate: currency.exchangeRateToPhp,
					status: "Draft",
					fiscalYear: period.fiscalYear,
					notes: this.normalizeNullableText(input.notes),
					// Keep verified book sources; tag source-free manual GJ on the server.
					isManual: true,
					sourceModule: input.source?.sourceModule ?? "general-journal",
					sourceDocumentType: input.source?.sourceDocumentType ?? "manual-journal",
					sourceDocumentId: input.source?.sourceDocumentId ?? null,
					sourceReference:
						sourceDocument?.sourceReference ??
						input.source?.sourceReference ??
						input.source?.sourceDocumentId ??
						null,
					branchId: input.source?.branchId ?? null,
					terminalId: input.source?.terminalId ?? null,
					customerId: input.source?.customerId ?? null,
					supplierId: input.source?.supplierId ?? null,
					preparerId: input.createdById ?? null,
					createdById: input.createdById ?? null,
					createdAt: now,
					updatedAt: now,
				})
				.returning({ id: glJournalEntries.id })

			if (!created) throw new ConflictException("Failed to create journal entry.")

			await tx.insert(glJournalEntryLines).values(
				normalizedLines.map((line, index) => ({
					entryId: created.id,
					lineNo: index + 1,
					accountId: line.accountId,
					debitAmount: line.debitAmount,
					creditAmount: line.creditAmount,
					currencyAmount: line.currencyAmount,
					remarks: line.remarks,
					createdAt: now,
					updatedAt: now,
				}))
			)

			if (sourceDocument) {
				await tx
					.update(looseleafSourceDocuments)
					.set({ canonicalJournalEntryId: created.id, updatedAt: now })
					.where(eq(looseleafSourceDocuments.id, sourceDocument.id))
			}

			return created.id
		})

		await this.auditJournal(
			"create",
			createdId,
			`Created ${input.source?.sourceModule ? "generated" : "manual"} journal entry ${referenceNo}.`,
			input.createdById
		)
		return this.getJournalEntry(createdId)
	}

	async updateJournalEntry(
		input: JournalEntryUpdateInput,
		actorId: string
	): Promise<JournalEntryOutput> {
		const actor = await requireCompanyActor(actorId)
		if (!canWriteCompanyAccounting(actor))
			throw new ForbiddenException(
				"Company accounting access is required for manual journal changes."
			)
		this.assertManualSource(input.source)
		const existing = await this.getJournalEntryRow(input.id)
		if (!existing.isManual)
			throw new ForbiddenException("Correct automatic journals through their source module.")
		const companyId = await this.assertJournalCompany(existing, actorId)
		if (
			input.source &&
			(input.source.sourceModule !== existing.sourceModule ||
				input.source.sourceDocumentType !== existing.sourceDocumentType ||
				input.source.sourceDocumentId !== existing.sourceDocumentId)
		) {
			throw new BadRequestException("A journal's source identity cannot be changed.")
		}
		await this.assertSourceDimensions(input.source, companyId)
		if (existing.status === "Posted" || existing.status === "Reversed") {
			// Editing a posted/reversed entry would amount to reopening a closed book.
			await this.auditJournal(
				"update",
				input.id,
				`Blocked reopen attempt: edit of ${existing.status} entry ${existing.referenceNo}.`,
				input.updatedById
			)
			throw new BadRequestException(`${existing.status} journal entries cannot be edited.`)
		}

		const period = await this.getPeriodRow(input.periodId)
		if (period.companyId !== companyId) {
			throw new BadRequestException("The selected period is outside the active company workspace.")
		}
		if (period.status === "Closed") {
			await this.auditJournal(
				"update",
				input.id,
				`Blocked reopen attempt: edit of ${existing.referenceNo} in closed period ${period.label}.`,
				input.updatedById
			)
			throw new BadRequestException("Cannot edit a journal entry in a closed period.")
		}
		const currency = await this.getCurrencyRow(input.currencyCode)
		const normalizedLines = await this.normalizeJournalLines(
			input.lines,
			currency.exchangeRateToPhp,
			companyId
		)
		this.ensureBalanced(normalizedLines)

		const now = new Date()

		await this.db.transaction(async tx => {
			const [locked] = await tx
				.select()
				.from(glJournalEntries)
				.where(eq(glJournalEntries.id, input.id))
				.for("update")
			if (!locked || ["Posted", "Reversed"].includes(locked.status))
				throw new ConflictException("The journal has already been posted.")
			if (locked.updatedAt.getTime() !== existing.updatedAt.getTime())
				throw new ConflictException("The journal changed; reload before editing.")
			await tx
				.update(glJournalEntries)
				.set({
					status: "Draft",
					reviewerId: null,
					preparerId: actorId,
					entryDate: this.parseDate(input.entryDate),
					description: input.description.trim(),
					period: period.label,
					currencyCode: currency.currencyCode,
					exchangeRate: currency.exchangeRateToPhp,
					fiscalYear: period.fiscalYear,
					notes:
						input.notes === undefined ? existing.notes : this.normalizeNullableText(input.notes),
					sourceModule: input.source?.sourceModule ?? existing.sourceModule,
					sourceDocumentType: input.source?.sourceDocumentType ?? existing.sourceDocumentType,
					sourceDocumentId: input.source?.sourceDocumentId ?? existing.sourceDocumentId,
					branchId: input.source?.branchId ?? existing.branchId,
					terminalId: input.source?.terminalId ?? existing.terminalId,
					customerId: input.source?.customerId ?? existing.customerId,
					supplierId: input.source?.supplierId ?? existing.supplierId,
					updatedAt: now,
				})
				.where(eq(glJournalEntries.id, input.id))

			await tx.delete(glJournalEntryLines).where(eq(glJournalEntryLines.entryId, input.id))
			await tx.insert(glJournalEntryLines).values(
				normalizedLines.map((line, index) => ({
					entryId: input.id,
					lineNo: index + 1,
					accountId: line.accountId,
					debitAmount: line.debitAmount,
					creditAmount: line.creditAmount,
					currencyAmount: line.currencyAmount,
					remarks: line.remarks,
					createdAt: existing.createdAt,
					updatedAt: now,
				}))
			)
		})

		await this.auditJournal(
			"update",
			input.id,
			`Edited journal entry ${existing.referenceNo}.`,
			input.updatedById
		)
		return this.getJournalEntry(input.id)
	}

	async postJournalEntry(id: number, updatedById: string): Promise<JournalEntryOutput> {
		const actor = await requireCompanyActor(updatedById)
		if (!canWriteCompanyAccounting(actor))
			throw new ForbiddenException("Company accounting access is required for manual posting.")
		const entry = await this.db.transaction(async tx => {
			const [current] = await tx
				.select()
				.from(glJournalEntries)
				.where(and(eq(glJournalEntries.id, id), eq(glJournalEntries.companyId, actor.companyId)))
				.for("update")
			if (!current) throw new NotFoundException(`Journal entry #${id} not found.`)
			if (!current.isManual)
				throw new BadRequestException("Post automatic journals through their source module.")
			if (
				current.status !== "For Review" ||
				!current.reviewerId ||
				current.reviewerId === current.preparerId ||
				current.reviewerId === current.createdById
			) {
				throw new BadRequestException(
					"An independent review is required before posting a manual journal."
				)
			}
			const [period] = await tx
				.select()
				.from(glPeriods)
				.where(
					and(
						eq(glPeriods.companyId, actor.companyId),
						eq(glPeriods.fiscalYear, current.fiscalYear),
						eq(glPeriods.label, current.period)
					)
				)
				.for("share")
			if (!period || period.status !== "Open")
				throw new BadRequestException("Cannot post a journal entry outside an open period.")
			const lines = await tx
				.select()
				.from(glJournalEntryLines)
				.where(eq(glJournalEntryLines.entryId, id))
			if (lines.length < 2 || lines.some(line => !line.accountId))
				throw new BadRequestException("At least two mapped lines are required.")
			await this.ensureActiveAccounts(
				Array.from(new Set(lines.map(line => line.accountId!))),
				actor.companyId
			)
			this.ensureBalanced(lines)
			await tx
				.update(glJournalEntries)
				.set({
					status: "Posted",
					postedAt: new Date(),
					postedById: updatedById,
					updatedAt: new Date(),
				})
				.where(eq(glJournalEntries.id, id))
			return current
		})
		await this.auditJournal("post", id, `Posted journal entry ${entry.referenceNo}.`, updatedById)
		return this.getJournalEntry(id)
	}

	async reviewJournalEntry(id: number, reviewedById: string): Promise<JournalEntryOutput> {
		const actor = await requireCompanyActor(reviewedById)
		if (!canWriteCompanyAccounting(actor))
			throw new ForbiddenException(
				"Company accounting access is required for manual journal review."
			)
		const entry = await this.db.transaction(async tx => {
			const [current] = await tx
				.select()
				.from(glJournalEntries)
				.where(and(eq(glJournalEntries.id, id), eq(glJournalEntries.companyId, actor.companyId)))
				.for("update")
			if (!current) throw new NotFoundException(`Journal entry #${id} not found.`)
			if (!current.isManual || current.status !== "Draft")
				throw new BadRequestException("Only a draft manual journal can be reviewed.")
			if (current.preparerId === reviewedById || current.createdById === reviewedById) {
				throw new ForbiddenException("A different company reviewer must review this journal.")
			}
			await tx
				.update(glJournalEntries)
				.set({ status: "For Review", reviewerId: reviewedById, updatedAt: new Date() })
				.where(eq(glJournalEntries.id, id))
			return current
		})
		await this.auditJournal(
			"update",
			id,
			`Independently reviewed journal entry ${entry.referenceNo}.`,
			reviewedById
		)
		return this.getJournalEntry(id)
	}

	async reverseJournalEntry(
		id: number,
		reason: string | undefined,
		reversedById: string
	): Promise<JournalEntryOutput> {
		const original = await this.getJournalEntryRow(id)
		const companyId = await this.assertJournalCompany(original, reversedById)
		if (original.status !== "Posted") {
			throw new BadRequestException("Only a posted journal entry can be reversed.")
		}
		if (!original.isManual) {
			throw new BadRequestException(
				"This journal was generated by a source transaction. Reverse or correct that transaction in its source module."
			)
		}
		if (original.reversedEntryId) {
			throw new BadRequestException(
				"A reversal entry cannot be reversed again. Prepare a new correcting journal entry instead."
			)
		}

		const period = await this.getPeriodByLabel(original.fiscalYear, original.period, companyId)
		if (period.status === "Closed") {
			await this.auditJournal(
				"update",
				id,
				`Blocked reopen attempt: reverse of ${original.referenceNo} in closed period ${original.period}.`,
				reversedById
			)
			throw new BadRequestException("Cannot reverse a journal entry in a closed period.")
		}

		const lines = await this.getJournalLineRows([id])
		if (lines.length === 0) {
			throw new BadRequestException("Journal entry has no lines to reverse.")
		}

		const now = new Date()
		const reversalPeriod = derivePostingPeriod(now)
		const currentPeriod = await this.getPeriodByLabel(
			reversalPeriod.fiscalYear,
			reversalPeriod.label,
			companyId
		)
		if (currentPeriod.status !== "Open") {
			throw new BadRequestException("Cannot create a reversal in a closed accounting period.")
		}
		const referenceNo = await this.generateJournalReference(reversalPeriod.fiscalYear)

		const reversalId = await this.db.transaction(async tx => {
			const [locked] = await tx
				.select()
				.from(glJournalEntries)
				.where(and(eq(glJournalEntries.id, original.id), eq(glJournalEntries.companyId, companyId)))
				.for("update")
				.limit(1)
			if (!locked || locked.status !== "Posted" || !locked.isManual) {
				throw new ConflictException("The journal entry is no longer available for manual reversal.")
			}
			const [existingReversal] = await tx
				.select({ id: glJournalEntries.id })
				.from(glJournalEntries)
				.where(
					and(
						eq(glJournalEntries.companyId, companyId),
						eq(glJournalEntries.reversedEntryId, original.id)
					)
				)
				.limit(1)
			if (existingReversal) return existingReversal.id
			const [created] = await tx
				.insert(glJournalEntries)
				.values({
					companyId,
					entryDate: now,
					description: `Reversal of ${original.referenceNo}${reason ? ` — ${reason.trim()}` : ""}`,
					referenceNo,
					period: reversalPeriod.label,
					currencyCode: original.currencyCode,
					exchangeRate: original.exchangeRate,
					status: "Posted",
					fiscalYear: reversalPeriod.fiscalYear,
					isManual: original.isManual,
					reversedEntryId: original.id,
					sourceModule: "general-ledger",
					sourceDocumentType: "manual-journal-reversal",
					sourceDocumentId: String(original.id),
					sourceReference: original.referenceNo,
					branchId: original.branchId,
					terminalId: original.terminalId,
					customerId: original.customerId,
					supplierId: original.supplierId,
					preparerId: reversedById ?? original.preparerId,
					postedById: reversedById ?? original.createdById,
					postedAt: now,
					createdById: reversedById ?? original.createdById,
					createdAt: now,
					updatedAt: now,
				})
				.returning({ id: glJournalEntries.id })

			if (!created) throw new ConflictException("Failed to create reversal entry.")

			// Swap debit and credit on every line.
			await tx.insert(glJournalEntryLines).values(
				lines.map((line, index) => ({
					entryId: created.id,
					lineNo: index + 1,
					accountId: line.accountId,
					debitAmount: line.creditAmount,
					creditAmount: line.debitAmount,
					currencyAmount: line.currencyAmount,
					remarks: line.remarks,
					createdAt: now,
					updatedAt: now,
				}))
			)

			await tx
				.update(glJournalEntries)
				// Preserve the original posted movement. Its separate opposite entry nets it to zero.
				.set({ updatedAt: now })
				.where(eq(glJournalEntries.id, original.id))

			return created.id
		})

		await this.auditJournal(
			"void",
			original.id,
			`Reversed journal entry ${original.referenceNo} via reversal #${reversalId}.`,
			reversedById
		)
		return this.getJournalEntry(reversalId)
	}

	private async auditJournal(
		action: "create" | "update" | "post" | "void",
		entryId: number,
		activity: string,
		userId?: string | null
	) {
		try {
			const [entry] = await this.db
				.select({
					companyId: glJournalEntries.companyId,
					referenceNo: glJournalEntries.referenceNo,
					branchId: glJournalEntries.branchId,
					terminalId: glJournalEntries.terminalId,
				})
				.from(glJournalEntries)
				.where(eq(glJournalEntries.id, entryId))
				.limit(1)
			await recordWorkspaceAudit(this.db, {
				companyId: entry?.companyId ?? null,
				branchId: entry?.branchId ?? null,
				terminalId: entry?.terminalId ?? null,
				userId: userId ?? null,
				action,
				module: "general-ledger",
				entityName: "gl_journal_entries",
				entityId: String(entryId),
				activity,
				reference: entry?.referenceNo ?? null,
			})
		} catch {
			// Audit logging is best-effort; never block the journal operation on it.
		}
	}

	async deleteJournalEntry(id: number, actorId: string) {
		const actor = await requireCompanyActor(actorId)
		if (!canWriteCompanyAccounting(actor))
			throw new ForbiddenException(
				"Company accounting access is required for manual journal deletion."
			)
		await this.db.transaction(async tx => {
			const [entry] = await tx
				.select()
				.from(glJournalEntries)
				.where(and(eq(glJournalEntries.id, id), eq(glJournalEntries.companyId, actor.companyId)))
				.for("update")
			if (!entry) throw new NotFoundException(`Journal entry #${id} not found.`)
			if (!entry.isManual || ["Posted", "Reversed"].includes(entry.status))
				throw new BadRequestException("Only unposted manual journals can be deleted.")
			await tx.delete(glJournalEntries).where(eq(glJournalEntries.id, id))
		})
	}

	async listPeriods(input: PeriodListInput, actorId: string): Promise<PeriodOutput[]> {
		const companyId = await this.resolveUserCompanyId(actorId)
		const rows = input.fiscalYear
			? await this.db
					.select()
					.from(glPeriods)
					.where(
						and(eq(glPeriods.companyId, companyId), eq(glPeriods.fiscalYear, input.fiscalYear))
					)
					.orderBy(desc(glPeriods.fiscalYear), asc(glPeriods.periodNo))
			: await this.db
					.select()
					.from(glPeriods)
					.where(eq(glPeriods.companyId, companyId))
					.orderBy(desc(glPeriods.fiscalYear), asc(glPeriods.periodNo))

		return rows.map(row => this.mapPeriod(row))
	}

	async createPeriod(input: PeriodCreateInput, actorId: string): Promise<PeriodOutput> {
		const companyId = await this.resolveUserCompanyId(actorId)
		const [existing] = await this.db
			.select({ id: glPeriods.id })
			.from(glPeriods)
			.where(
				and(
					eq(glPeriods.companyId, companyId),
					eq(glPeriods.fiscalYear, input.fiscalYear.trim()),
					eq(glPeriods.periodNo, input.periodNo)
				)
			)
			.limit(1)

		if (existing) {
			throw new ConflictException(
				`Period ${input.periodNo} for fiscal year ${input.fiscalYear} already exists.`
			)
		}

		const [created] = await this.db
			.insert(glPeriods)
			.values({
				companyId,
				fiscalYear: input.fiscalYear.trim(),
				periodNo: input.periodNo,
				label: input.label.trim(),
				status: "Open",
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) throw new ConflictException("Failed to create period.")
		return this.mapPeriod(created)
	}

	async openPeriod(id: number, actorId: string): Promise<PeriodOutput> {
		const period = await this.getPeriodRow(id)
		if (period.companyId !== (await this.resolveUserCompanyId(actorId)))
			throw new NotFoundException(`GL period #${id} not found.`)
		const [updated] = await this.db
			.update(glPeriods)
			.set({ status: "Open", closedAt: null, closedById: null, updatedAt: new Date() })
			.where(eq(glPeriods.id, id))
			.returning()

		if (!updated) throw new NotFoundException(`GL period #${id} not found.`)
		return this.mapPeriod(updated)
	}

	async closePeriod(id: number, updatedById: string): Promise<PeriodOutput> {
		const period = await this.getPeriodRow(id)
		if (period.companyId !== (await this.resolveUserCompanyId(updatedById)))
			throw new NotFoundException(`GL period #${id} not found.`)
		const now = new Date()
		const [updated] = await this.db
			.update(glPeriods)
			.set({ status: "Closed", closedAt: now, closedById: updatedById ?? null, updatedAt: now })
			.where(eq(glPeriods.id, id))
			.returning()

		if (!updated) throw new NotFoundException(`GL period #${id} not found.`)
		return this.mapPeriod(updated)
	}

	async listCurrencies(input: CurrencyListInput): Promise<CurrencyOutput[]> {
		const conditions = [
			input.search?.trim()
				? or(
						ilike(glCurrencies.currencyCode, `%${input.search.trim().toUpperCase()}%`),
						ilike(glCurrencies.name, `%${input.search.trim()}%`)
					)
				: undefined,
			input.isActive === undefined ? undefined : eq(glCurrencies.isActive, input.isActive),
		].filter(Boolean)

		const query = this.db.select().from(glCurrencies)
		const rows =
			conditions.length > 0
				? await query
						.where(and(...conditions))
						.orderBy(desc(glCurrencies.isBase), asc(glCurrencies.currencyCode))
				: await query.orderBy(desc(glCurrencies.isBase), asc(glCurrencies.currencyCode))

		return rows.map(row => this.mapCurrency(row))
	}

	async createCurrency(input: CurrencyCreateInput, actorId: string): Promise<CurrencyOutput> {
		await assertPlatformAdministrator(actorId)
		const currencyCode = input.currencyCode.trim().toUpperCase()
		const [existing] = await this.db
			.select({ currencyCode: glCurrencies.currencyCode })
			.from(glCurrencies)
			.where(eq(glCurrencies.currencyCode, currencyCode))
			.limit(1)

		if (existing) {
			throw new ConflictException(`Currency ${currencyCode} already exists.`)
		}

		const created = await this.db.transaction(async tx => {
			if (input.isBase) {
				await tx.update(glCurrencies).set({ isBase: false, updatedAt: new Date() })
			}

			const [row] = await tx
				.insert(glCurrencies)
				.values({
					currencyCode,
					name: input.name.trim(),
					exchangeRateToPhp: this.normalizePositiveDecimal(
						input.exchangeRateToPhp,
						"Exchange rate"
					),
					isBase: input.isBase ?? false,
					isActive: input.isActive ?? true,
					createdAt: new Date(),
					updatedAt: new Date(),
				})
				.returning()

			if (!row) throw new ConflictException("Failed to create currency.")
			return row
		})

		return this.mapCurrency(created)
	}

	async updateCurrency(input: CurrencyUpdateInput, actorId: string): Promise<CurrencyOutput> {
		await assertPlatformAdministrator(actorId)
		const existing = await this.getCurrencyEntityRow(input.currencyCode)

		const updated = await this.db.transaction(async tx => {
			if (input.isBase) {
				await tx.update(glCurrencies).set({ isBase: false, updatedAt: new Date() })
			}

			const [row] = await tx
				.update(glCurrencies)
				.set({
					name: input.name?.trim() ?? existing.name,
					exchangeRateToPhp:
						input.exchangeRateToPhp !== undefined
							? this.normalizePositiveDecimal(input.exchangeRateToPhp, "Exchange rate")
							: existing.exchangeRateToPhp,
					isBase: input.isBase ?? existing.isBase,
					isActive: input.isActive ?? existing.isActive,
					updatedAt: new Date(),
				})
				.where(eq(glCurrencies.currencyCode, existing.currencyCode))
				.returning()

			if (!row) throw new NotFoundException(`Currency ${existing.currencyCode} not found.`)
			return row
		})

		return this.mapCurrency(updated)
	}

	async deleteCurrency(currencyCode: string, actorId: string) {
		await assertPlatformAdministrator(actorId)
		const existing = await this.getCurrencyEntityRow(currencyCode)
		if (existing.isBase) {
			throw new BadRequestException("The base currency cannot be deleted.")
		}

		const [linkedEntry] = await this.db
			.select({ id: glJournalEntries.id })
			.from(glJournalEntries)
			.where(eq(glJournalEntries.currencyCode, existing.currencyCode))
			.limit(1)

		if (linkedEntry) {
			throw new BadRequestException(
				`Currency ${existing.currencyCode} is already referenced by journal entries.`
			)
		}

		await this.db.delete(glCurrencies).where(eq(glCurrencies.currencyCode, existing.currencyCode))
	}

	async getAccountBalanceTrend(
		input: AccountBalanceTrendInput,
		actorId: string
	): Promise<AccountBalanceTrendOutput[]> {
		const companyId = await this.resolveUserCompanyId(actorId)
		const conditions = [
			inArray(glJournalEntries.status, ["Posted", "Reversed"]),
			eq(glJournalEntries.companyId, companyId),
			input.startDate
				? gte(glJournalEntries.entryDate, this.parseFilterDate(input.startDate))
				: undefined,
			input.endDate
				? lt(glJournalEntries.entryDate, this.parseFilterDate(input.endDate, true))
				: undefined,
			input.classification
				? eq(financeChartAccounts.classification, input.classification)
				: undefined,
		].filter(Boolean)

		const rows = await this.db
			.select({
				entryDate: glJournalEntries.entryDate,
				accountId: glJournalEntryLines.accountId,
				accountCode: financeChartAccounts.accountCode,
				title: chartOfAccounts.accountName,
				classification: chartOfAccounts.accountType,
				debitAmount: glJournalEntryLines.debitAmount,
				creditAmount: glJournalEntryLines.creditAmount,
			})
			.from(glJournalEntryLines)
			.innerJoin(glJournalEntries, eq(glJournalEntryLines.entryId, glJournalEntries.id))
			.leftJoin(financeChartAccounts, eq(glJournalEntryLines.accountId, financeChartAccounts.id))
			.leftJoin(
				chartOfAccounts,
				and(
					eq(chartOfAccounts.companyId, glJournalEntries.companyId),
					eq(chartOfAccounts.accountCode, financeChartAccounts.accountCode)
				)
			)
			.where(and(...conditions))
			.orderBy(asc(glJournalEntries.entryDate), asc(glJournalEntryLines.lineNo))

		const bucketOrder = Array.from(
			new Set(rows.map(row => this.toMonthBucket(row.entryDate)))
		).sort((left, right) => left.localeCompare(right))

		const accountMap = new Map<
			number,
			{
				accountId: number
				accountCode: string
				title: string
				classification: string | null
				totalDebit: number
				totalCredit: number
				buckets: Map<string, { debitTotal: number; creditTotal: number }>
			}
		>()

		for (const row of rows) {
			if (!row.accountId || !row.accountCode || !row.title) continue
			const current = accountMap.get(row.accountId) ?? {
				accountId: row.accountId,
				accountCode: row.accountCode,
				title: row.title,
				classification: row.classification,
				totalDebit: 0,
				totalCredit: 0,
				buckets: new Map(),
			}

			const bucket = this.toMonthBucket(row.entryDate)
			const bucketTotals = current.buckets.get(bucket) ?? { debitTotal: 0, creditTotal: 0 }
			const debit = Number(row.debitAmount)
			const credit = Number(row.creditAmount)

			bucketTotals.debitTotal += debit
			bucketTotals.creditTotal += credit
			current.totalDebit += debit
			current.totalCredit += credit
			current.buckets.set(bucket, bucketTotals)
			accountMap.set(row.accountId, current)
		}

		return Array.from(accountMap.values())
			.map(account => {
				let runningBalance = 0
				const points = bucketOrder.map(bucket => {
					const bucketTotals = account.buckets.get(bucket) ?? { debitTotal: 0, creditTotal: 0 }
					runningBalance += bucketTotals.debitTotal - bucketTotals.creditTotal
					return {
						bucket,
						balance: runningBalance.toFixed(2),
						debitTotal: bucketTotals.debitTotal.toFixed(2),
						creditTotal: bucketTotals.creditTotal.toFixed(2),
					}
				})

				return {
					accountId: account.accountId,
					accountCode: account.accountCode,
					title: account.title,
					classification: account.classification,
					currentBalance: (account.totalDebit - account.totalCredit).toFixed(2),
					totalDebit: account.totalDebit.toFixed(2),
					totalCredit: account.totalCredit.toFixed(2),
					points,
				}
			})
			.sort((left, right) =>
				left.accountCode.localeCompare(right.accountCode, undefined, { numeric: true })
			)
	}

	async getAccountBook(input: AccountBookInput, actorId: string) {
		return this.readCompanyAccountBook(input, await this.resolveUserCompanyId(actorId))
	}

	private async readCompanyAccountBook(input: AccountBookInput, companyId: string) {
		const accounts = await this.db
			.select({
				accountCode: chartOfAccounts.accountCode,
				accountName: chartOfAccounts.accountName,
				classification: chartOfAccounts.accountType,
				normalBalance: chartOfAccounts.normalBalance,
			})
			.from(chartOfAccounts)
			.where(
				and(
					eq(chartOfAccounts.companyId, companyId),
					eq(chartOfAccounts.isActive, true),
					eq(chartOfAccounts.isPostingAccount, true)
				)
			)
		const rows = await this.db
			.select({
				accountCode: financeChartAccounts.accountCode,
				entryDate: glJournalEntries.entryDate,
				debit: glJournalEntryLines.debitAmount,
				credit: glJournalEntryLines.creditAmount,
				sourceModule: glJournalEntries.sourceModule,
				sourceDocumentType: glJournalEntries.sourceDocumentType,
				description: glJournalEntries.description,
				referenceNo: glJournalEntries.referenceNo,
			})
			.from(glJournalEntryLines)
			.innerJoin(glJournalEntries, eq(glJournalEntryLines.entryId, glJournalEntries.id))
			.innerJoin(financeChartAccounts, eq(glJournalEntryLines.accountId, financeChartAccounts.id))
			.where(
				and(
					eq(glJournalEntries.companyId, companyId),
					inArray(glJournalEntries.status, ["Posted", "Reversed"]),
					lt(glJournalEntries.entryDate, this.parseFilterDate(`${input.year}-12-31`, true))
				)
			)
		return buildLedgerBook({
			year: input.year,
			month: input.month,
			accountCode: input.accountCode,
			search: input.search,
			accountFrom: input.accountFrom,
			accountTo: input.accountTo,
			hideInactive: input.hideInactive,
			accounts: accounts.flatMap(account => {
				if (account.normalBalance !== "debit" && account.normalBalance !== "credit") return []
				return [
					{
						accountCode: account.accountCode,
						accountName: account.accountName,
						classification: account.classification,
						normalBalance: this.resolveNormalBalance(account.normalBalance, account.classification),
					},
				]
			}),
			movements: rows.flatMap(row => {
				try {
					return [
						{
							accountCode: row.accountCode,
							entryDate: this.formatDate(row.entryDate),
							debit: Number(row.debit),
							credit: Number(row.credit),
							sourceModule: row.sourceModule,
							sourceDocumentType: row.sourceDocumentType,
							description: row.description,
							referenceNo: row.referenceNo,
						},
					]
				} catch {
					return []
				}
			}),
		})
	}

	async getAccountLedger(input: AccountLedgerInput, actorId: string): Promise<AccountLedgerOutput> {
		const companyId = await this.resolveUserCompanyId(actorId)
		return (await this.readCompanyAccountLedger(input, companyId)).ledger
	}

	private async readCompanyAccountLedger(
		input: AccountLedgerInput,
		companyId: string,
		options: { includeBeginningBalance?: boolean } = {}
	): Promise<LedgerReadResult> {
		const period = input.periodId ? await this.getPeriodRow(input.periodId) : null
		if (period?.companyId && period.companyId !== companyId)
			throw new BadRequestException(
				"The selected period is outside the authenticated company workspace."
			)
		if (!input.accountId && !input.accountCode) {
			return this.getAllAccountsLedger(input, companyId, period)
		}

		const account = await this.getChartAccountRowForLedger(input, companyId)
		const accountId = account.id
		const normalBalance = this.resolveNormalBalance(account.normalBalance, account.classification)
		const sign = normalBalance === "debit" ? 1 : -1

		const dimensionConditions = [
			eq(glJournalEntries.companyId, companyId),
			input.sourceModule ? eq(glJournalEntries.sourceModule, input.sourceModule) : undefined,
			input.branchId ? eq(glJournalEntries.branchId, input.branchId) : undefined,
			input.terminalId ? eq(glJournalEntries.terminalId, input.terminalId) : undefined,
			input.customerId ? eq(glJournalEntries.customerId, input.customerId) : undefined,
			input.supplierId ? eq(glJournalEntries.supplierId, input.supplierId) : undefined,
			input.fiscalYear ? eq(glJournalEntries.fiscalYear, input.fiscalYear) : undefined,
			period ? eq(glJournalEntries.period, period.label) : undefined,
		].filter(Boolean)

		// Beginning balance: net posted movement on this account strictly before the window.
		let beginningBalance = 0
		if (input.dateFrom && options.includeBeginningBalance !== false) {
			const priorRows = await this.db
				.select({
					debit: glJournalEntryLines.debitAmount,
					credit: glJournalEntryLines.creditAmount,
				})
				.from(glJournalEntryLines)
				.innerJoin(glJournalEntries, eq(glJournalEntryLines.entryId, glJournalEntries.id))
				.where(
					and(
						eq(glJournalEntryLines.accountId, accountId),
						inArray(glJournalEntries.status, ["Posted", "Reversed"]),
						lt(glJournalEntries.entryDate, this.parseFilterDate(input.dateFrom)),
						...dimensionConditions
					)
				)
			beginningBalance = priorRows.reduce(
				(sum, row) => sum + sign * (Number(row.debit) - Number(row.credit)),
				0
			)
		}

		const windowConditions = [
			eq(glJournalEntryLines.accountId, accountId),
			inArray(glJournalEntries.status, ["Posted", "Reversed"]),
			input.dateFrom
				? gte(glJournalEntries.entryDate, this.parseFilterDate(input.dateFrom))
				: undefined,
			input.dateTo
				? lt(glJournalEntries.entryDate, this.parseFilterDate(input.dateTo, true))
				: undefined,
			...dimensionConditions,
		].filter(Boolean)

		const lineRows = await this.db
			.select({
				lineId: glJournalEntryLines.id,
				entryId: glJournalEntries.id,
				entryDate: glJournalEntries.entryDate,
				period: glJournalEntries.period,
				referenceNo: glJournalEntries.referenceNo,
				description: glJournalEntries.description,
				accountCode: financeChartAccounts.accountCode,
				accountTitle: chartOfAccounts.accountName,
				debit: glJournalEntryLines.debitAmount,
				credit: glJournalEntryLines.creditAmount,
				remarks: glJournalEntryLines.remarks,
				sourceModule: glJournalEntries.sourceModule,
				sourceDocumentType: glJournalEntries.sourceDocumentType,
				sourceDocumentId: glJournalEntries.sourceDocumentId,
				sourceReference: glJournalEntries.sourceReference,
				branchId: glJournalEntries.branchId,
				terminalId: glJournalEntries.terminalId,
				customerId: glJournalEntries.customerId,
				supplierId: glJournalEntries.supplierId,
			})
			.from(glJournalEntryLines)
			.innerJoin(glJournalEntries, eq(glJournalEntryLines.entryId, glJournalEntries.id))
			.innerJoin(financeChartAccounts, eq(glJournalEntryLines.accountId, financeChartAccounts.id))
			.leftJoin(
				chartOfAccounts,
				and(
					eq(chartOfAccounts.companyId, glJournalEntries.companyId),
					eq(chartOfAccounts.accountCode, financeChartAccounts.accountCode)
				)
			)
			.where(and(...windowConditions))
			.orderBy(
				asc(glJournalEntries.entryDate),
				asc(glJournalEntries.id),
				asc(glJournalEntryLines.lineNo)
			)

		const names = await this.resolveDimensionNames(
			lineRows.map(row => ({
				branchId: row.branchId,
				terminalId: row.terminalId,
				customerId: row.customerId,
				supplierId: row.supplierId,
			})),
			companyId
		)

		let runningBalance = beginningBalance
		let totalDebit = 0
		let totalCredit = 0
		const lines: LedgerLineOutput[] = lineRows.map(row => {
			const debit = Number(row.debit)
			const credit = Number(row.credit)
			totalDebit += debit
			totalCredit += credit
			runningBalance += sign * (debit - credit)
			return {
				lineId: row.lineId,
				entryId: row.entryId,
				entryDate: this.formatDate(row.entryDate),
				period: row.period,
				referenceNo: row.referenceNo,
				description: row.description,
				accountCode: row.accountCode,
				accountTitle: row.accountTitle ?? "Unmapped company account",
				debit: debit.toFixed(2),
				credit: credit.toFixed(2),
				runningBalance: runningBalance.toFixed(2),
				remarks: row.remarks,
				source: this.buildSourceTrace(row, names),
			}
		})

		const endingBalance = runningBalance
		// Net movement contradicting the normal balance (e.g. an asset account whose
		// posted activity nets to a credit balance) signals inconsistent source data.
		const netMovement = sign * (totalDebit - totalCredit)
		const hasImbalanceWarning = endingBalance < -0.009 && netMovement < -0.009

		return {
			ledger: {
				accountId: account.id,
				accountCode: account.accountCode,
				title: account.title,
				classification: account.classification,
				normalBalance,
				beginningBalance: beginningBalance.toFixed(2),
				totalDebit: totalDebit.toFixed(2),
				totalCredit: totalCredit.toFixed(2),
				endingBalance: endingBalance.toFixed(2),
				hasImbalanceWarning,
				lines,
			},
			periodByEntry: new Map(lineRows.map(row => [row.entryId, row.period])),
		}
	}

	private async getAllAccountsLedger(
		input: AccountLedgerInput,
		companyId: string,
		period: PeriodRow | null
	): Promise<LedgerReadResult> {
		await this.syncFinanceChartAccountsFromPrimaryChart(companyId)
		const conditions = [
			inArray(glJournalEntries.status, ["Posted", "Reversed"]),
			eq(glJournalEntries.companyId, companyId),
			input.dateFrom
				? gte(glJournalEntries.entryDate, this.parseFilterDate(input.dateFrom))
				: undefined,
			input.dateTo
				? lt(glJournalEntries.entryDate, this.parseFilterDate(input.dateTo, true))
				: undefined,
			input.sourceModule ? eq(glJournalEntries.sourceModule, input.sourceModule) : undefined,
			input.branchId ? eq(glJournalEntries.branchId, input.branchId) : undefined,
			input.terminalId ? eq(glJournalEntries.terminalId, input.terminalId) : undefined,
			input.customerId ? eq(glJournalEntries.customerId, input.customerId) : undefined,
			input.supplierId ? eq(glJournalEntries.supplierId, input.supplierId) : undefined,
			input.fiscalYear ? eq(glJournalEntries.fiscalYear, input.fiscalYear) : undefined,
			period ? eq(glJournalEntries.period, period.label) : undefined,
		].filter(Boolean)

		const lineRows = await this.db
			.select({
				lineId: glJournalEntryLines.id,
				entryId: glJournalEntries.id,
				entryDate: glJournalEntries.entryDate,
				period: glJournalEntries.period,
				referenceNo: glJournalEntries.referenceNo,
				description: glJournalEntries.description,
				accountCode: financeChartAccounts.accountCode,
				accountTitle: chartOfAccounts.accountName,
				debit: glJournalEntryLines.debitAmount,
				credit: glJournalEntryLines.creditAmount,
				remarks: glJournalEntryLines.remarks,
				sourceModule: glJournalEntries.sourceModule,
				sourceDocumentType: glJournalEntries.sourceDocumentType,
				sourceDocumentId: glJournalEntries.sourceDocumentId,
				sourceReference: glJournalEntries.sourceReference,
				branchId: glJournalEntries.branchId,
				terminalId: glJournalEntries.terminalId,
				customerId: glJournalEntries.customerId,
				supplierId: glJournalEntries.supplierId,
			})
			.from(glJournalEntryLines)
			.innerJoin(glJournalEntries, eq(glJournalEntryLines.entryId, glJournalEntries.id))
			.leftJoin(financeChartAccounts, eq(glJournalEntryLines.accountId, financeChartAccounts.id))
			.leftJoin(
				chartOfAccounts,
				and(
					eq(chartOfAccounts.companyId, glJournalEntries.companyId),
					eq(chartOfAccounts.accountCode, financeChartAccounts.accountCode)
				)
			)
			.where(and(...conditions))
			.orderBy(
				asc(glJournalEntries.entryDate),
				asc(glJournalEntries.id),
				asc(glJournalEntryLines.lineNo)
			)

		const names = await this.resolveDimensionNames(
			lineRows.map(row => ({
				branchId: row.branchId,
				terminalId: row.terminalId,
				customerId: row.customerId,
				supplierId: row.supplierId,
			})),
			companyId
		)

		let runningBalance = 0
		let totalDebit = 0
		let totalCredit = 0
		const lines: LedgerLineOutput[] = lineRows.map(row => {
			const debit = Number(row.debit)
			const credit = Number(row.credit)
			totalDebit += debit
			totalCredit += credit
			runningBalance += debit - credit
			return {
				lineId: row.lineId,
				entryId: row.entryId,
				entryDate: this.formatDate(row.entryDate),
				period: row.period,
				referenceNo: row.referenceNo,
				description: row.description,
				accountCode: row.accountCode ?? "",
				accountTitle: row.accountTitle ?? "Unknown account",
				debit: debit.toFixed(2),
				credit: credit.toFixed(2),
				runningBalance: runningBalance.toFixed(2),
				remarks: row.remarks,
				source: this.buildSourceTrace(row, names),
			}
		})

		return {
			ledger: {
				accountId: 0,
				accountCode: "ALL",
				title: "All Accounts",
				classification: null,
				normalBalance: "debit",
				beginningBalance: "0.00",
				totalDebit: totalDebit.toFixed(2),
				totalCredit: totalCredit.toFixed(2),
				endingBalance: runningBalance.toFixed(2),
				hasImbalanceWarning: false,
				lines,
			},
			periodByEntry: new Map(lineRows.map(row => [row.entryId, row.period])),
		}
	}

	async exportLedger(input: LedgerExportInput, actorId: string): Promise<LedgerExportOutput> {
		const companyId = await this.resolveUserCompanyId(actorId)
		// Export the same selected posted movements as the ledger, never whole
		// matching journals (which also contain the other accounts' counterpart lines).
		const { ledger, periodByEntry } = await this.readCompanyAccountLedger(input, companyId, {
			includeBeginningBalance: false,
		})
		const accountId = ledger.accountId || null

		const rows = ledger.lines.map(line => {
			const sourceDocument = [line.source.sourceDocumentType, line.source.sourceDocumentId]
				.filter(Boolean)
				.join(" #")
			return {
				referenceNo: line.referenceNo,
				entryDate: line.entryDate,
				period: periodByEntry.get(line.entryId) ?? "",
				accountCode: line.accountCode,
				accountTitle: line.accountTitle,
				description: line.description,
				debit: line.debit,
				credit: line.credit,
				sourceModule: line.source.sourceModule,
				sourceDocument,
				branch: line.source.branchName,
				terminal: line.source.terminalCode,
				customer: line.source.customerName,
				supplier: line.source.supplierName,
			}
		})

		const rowCount = rows.length
		const generatedAt = new Date()
		const stamp = generatedAt.toISOString().slice(0, 10)

		// Audit the export with the filter set used, so reviews can trace who pulled what.
		try {
			await this.db.insert(auditLogs).values({
				companyId,
				userId: actorId,
				action: "export",
				module: "general-ledger",
				entityName: "General Ledger Export",
				entityId: accountId ? String(accountId) : null,
				activity: `Exported ${rowCount} ledger line(s).`,
				newValues: {
					accountId: accountId ?? null,
					accountCode: accountId ? ledger.accountCode : null,
					periodId: input.periodId ?? null,
					fiscalYear: input.fiscalYear ?? null,
					dateFrom: input.dateFrom ?? null,
					dateTo: input.dateTo ?? null,
					sourceModule: input.sourceModule ?? null,
					branchId: input.branchId ?? null,
					terminalId: input.terminalId ?? null,
					customerId: input.customerId ?? null,
					supplierId: input.supplierId ?? null,
					...(input.layout ? { layout: input.layout } : {}),
					rowCount,
				},
				createdAt: generatedAt,
			})
		} catch {
			// Audit logging must never block the export itself.
		}

		return {
			fileName: `general-ledger-${stamp}.csv`,
			mimeType: "text/csv",
			rowCount,
			content: reportCsv(ledgerReportColumns, rows, input.layout, "\n"),
			generatedAt: generatedAt.toISOString(),
		}
	}

	private mapChartAccount(row: ChartAccountRow): ChartAccountOutput {
		return {
			id: row.id,
			accountCode: row.accountCode,
			accountName: row.title,
			title: row.title,
			classification: row.classification,
			normalBalance: row.normalBalance ?? null,
			isActive: row.isActive,
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
		}
	}

	private async syncFinanceChartAccountsFromPrimaryChart(companyId?: string) {
		const primaryRows = await this.db
			.select({
				accountCode: chartOfAccounts.accountCode,
				accountName: chartOfAccounts.accountName,
				accountType: chartOfAccounts.accountType,
				normalBalance: chartOfAccounts.normalBalance,
				isActive: chartOfAccounts.isActive,
			})
			.from(chartOfAccounts)
			.where(
				and(
					eq(chartOfAccounts.isActive, true),
					eq(chartOfAccounts.isPostingAccount, true),
					companyId ? eq(chartOfAccounts.companyId, companyId) : undefined
				)
			)
			.orderBy(asc(chartOfAccounts.accountCode))

		if (primaryRows.length === 0) return
		const primaryByCode = new Map(primaryRows.map(row => [row.accountCode, row] as const))
		const uniquePrimaryRows = Array.from(primaryByCode.values())

		const existingRows = await this.db
			.select({ accountCode: financeChartAccounts.accountCode })
			.from(financeChartAccounts)
			.where(
				inArray(
					financeChartAccounts.accountCode,
					uniquePrimaryRows.map(row => row.accountCode)
				)
			)
		const existingCodes = new Set(existingRows.map(row => row.accountCode))
		const missingRows = uniquePrimaryRows.filter(row => !existingCodes.has(row.accountCode))

		if (missingRows.length === 0) return

		const now = new Date()
		await this.db
			.insert(financeChartAccounts)
			.values(
				missingRows.map(row => ({
					accountCode: row.accountCode,
					title: row.accountName,
					classification: this.mapPrimaryAccountType(row.accountType),
					normalBalance: row.normalBalance,
					isActive: row.isActive,
					createdAt: now,
					updatedAt: now,
				}))
			)
			.onConflictDoNothing({ target: financeChartAccounts.accountCode })
	}

	private mapPrimaryAccountType(accountType: string | null) {
		switch (accountType) {
			case "asset":
				return "Asset"
			case "contra_asset":
				return "Contra Asset"
			case "liability":
				return "Liability"
			case "equity":
				return "Equity"
			case "income":
			case "contra_income":
				return "Revenue"
			case "expense":
				return "Expense"
			default:
				return accountType
		}
	}

	// Falls back to the account classification when no explicit normal balance is set,
	// so legacy chart accounts still resolve a sensible debit/credit direction.
	private resolveNormalBalance(
		normalBalance: "debit" | "credit" | null,
		classification: string | null
	): "debit" | "credit" {
		if (normalBalance) return normalBalance
		if (["contra_asset", "contra asset"].includes((classification ?? "").trim().toLowerCase()))
			return "credit"
		const credit = ["Liability", "Equity", "Revenue", "Income"]
		return credit.includes((classification ?? "").trim()) ? "credit" : "debit"
	}

	private mapPeriod(row: PeriodRow): PeriodOutput {
		return {
			id: row.id,
			fiscalYear: row.fiscalYear,
			periodNo: row.periodNo,
			label: row.label,
			status: row.status as PeriodOutput["status"],
			closedAt: row.closedAt ? row.closedAt.toISOString() : null,
			closedById: row.closedById ?? null,
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
		}
	}

	private mapCurrency(row: CurrencyRow): CurrencyOutput {
		return {
			currencyCode: row.currencyCode,
			name: row.name,
			exchangeRateToPhp: row.exchangeRateToPhp,
			isBase: row.isBase,
			isActive: row.isActive,
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
		}
	}

	private async getChartAccountRow(id: number) {
		const [row] = await this.db
			.select()
			.from(financeChartAccounts)
			.where(eq(financeChartAccounts.id, id))
			.limit(1)

		if (!row) throw new NotFoundException(`Chart account #${id} not found.`)
		return row
	}

	private async getChartAccountRowForLedger(
		input: { accountId?: number; accountCode?: string },
		companyId: string
	) {
		if (!input.accountId && !input.accountCode?.trim()) {
			throw new BadRequestException("Account id or account code is required.")
		}
		await this.syncFinanceChartAccountsFromPrimaryChart(companyId)
		const [row] = await this.db
			.select({
				id: financeChartAccounts.id,
				accountCode: chartOfAccounts.accountCode,
				title: chartOfAccounts.accountName,
				classification: chartOfAccounts.accountType,
				normalBalance: chartOfAccounts.normalBalance,
				isActive: chartOfAccounts.isActive,
				createdAt: chartOfAccounts.createdAt,
				updatedAt: chartOfAccounts.updatedAt,
			})
			.from(financeChartAccounts)
			.innerJoin(
				chartOfAccounts,
				and(
					eq(chartOfAccounts.accountCode, financeChartAccounts.accountCode),
					eq(chartOfAccounts.companyId, companyId)
				)
			)
			.where(
				input.accountId
					? eq(financeChartAccounts.id, input.accountId)
					: eq(chartOfAccounts.accountCode, input.accountCode!.trim())
			)
			.limit(1)
		if (!row) throw new NotFoundException("Chart account not found in this company workspace.")
		return { ...row, classification: this.mapPrimaryAccountType(row.classification) }
	}

	private async getJournalEntryRow(id: number) {
		const [row] = await this.db
			.select()
			.from(glJournalEntries)
			.where(eq(glJournalEntries.id, id))
			.limit(1)

		if (!row) throw new NotFoundException(`Journal entry #${id} not found.`)
		return row
	}

	private async assertSourceDimensions(
		source: JournalEntryCreateInput["source"],
		companyId: string
	) {
		if (!source) return
		if (source.supplierId)
			throw new BadRequestException(
				"Legacy suppliers require reviewed company ownership before manual journal linking."
			)
		if (source.branchId) {
			const [branch] = await this.db
				.select({ id: branches.id })
				.from(branches)
				.where(and(eq(branches.id, source.branchId), eq(branches.companyId, companyId)))
				.limit(1)
			if (!branch) throw new NotFoundException("Branch is not available in this company.")
		}
		if (source.terminalId) {
			const [terminal] = await this.db
				.select({ id: posTerminals.id })
				.from(posTerminals)
				.innerJoin(branches, eq(branches.id, posTerminals.branchId))
				.where(and(eq(posTerminals.id, source.terminalId), eq(branches.companyId, companyId)))
				.limit(1)
			if (!terminal) throw new NotFoundException("Terminal is not available in this company.")
		}
		if (source.customerId) {
			const [customer] = await this.db
				.select({ id: customers.id })
				.from(customers)
				.where(and(eq(customers.id, source.customerId), eq(customers.companyId, companyId)))
				.limit(1)
			if (!customer) throw new NotFoundException("Customer is not available in this company.")
		}
	}

	private assertManualSource(source: JournalEntryCreateInput["source"]) {
		if (source && source.sourceDocumentType !== "looseleaf-source-document") {
			throw new BadRequestException(
				"Automatic source identities cannot be supplied to the manual journal endpoint."
			)
		}
	}

	private async resolveLooseleafSourceDocument(
		source: JournalEntryCreateInput["source"],
		companyId: string
	): Promise<{ id: number; sourceReference: string } | null> {
		if (source?.sourceDocumentType !== "looseleaf-source-document") return null

		const sourceDocumentId = Number(source.sourceDocumentId)
		if (!Number.isInteger(sourceDocumentId) || sourceDocumentId <= 0) {
			throw new BadRequestException("Select a valid source record from the chosen journal.")
		}

		const [sourceDocument] = await this.db
			.select({
				id: looseleafSourceDocuments.id,
				invoiceNo: looseleafSourceDocuments.invoiceNo,
				referenceNo: looseleafSourceDocuments.referenceNo,
				partyName: looseleafSourceDocuments.partyName,
				journalKind: looseleafSourceDocuments.journalKind,
				canonicalJournalEntryId: looseleafSourceDocuments.canonicalJournalEntryId,
			})
			.from(looseleafSourceDocuments)
			.where(
				and(
					eq(looseleafSourceDocuments.id, sourceDocumentId),
					eq(looseleafSourceDocuments.companyId, companyId)
				)
			)
			.limit(1)

		if (!sourceDocument) {
			throw new NotFoundException("The selected source record is not available in this workspace.")
		}
		if (sourceDocument.canonicalJournalEntryId) {
			throw new ConflictException(
				"The selected source record is already linked to a journal entry."
			)
		}
		const expectedSourceModule = {
			sales_book: "sales-book-journal",
			cash_receipts: "cash-receipts-journal",
			purchases_book: "purchases-book-journal",
			cash_disbursements: "cash-disbursements-journal",
		}[sourceDocument.journalKind]
		if (source.sourceModule !== expectedSourceModule) {
			throw new BadRequestException(
				"The selected record does not belong to the chosen journal source."
			)
		}

		return {
			id: sourceDocument.id,
			sourceReference: [
				sourceDocument.invoiceNo ?? sourceDocument.referenceNo,
				sourceDocument.partyName,
			]
				.filter(Boolean)
				.join(" · "),
		}
	}

	private async getJournalEntry(id: number) {
		const entry = await this.getJournalEntryRow(id)
		const [hydrated] = await this.hydrateJournalEntries([entry])
		if (!hydrated) throw new NotFoundException(`Journal entry #${id} not found.`)
		return hydrated
	}

	private async hydrateJournalEntries(rows: JournalEntryRow[]): Promise<JournalEntryOutput[]> {
		if (rows.length === 0) return []

		const entryIds = rows.map(row => row.id)
		const lineRows = await this.getJournalLineRows(entryIds)

		const fiscalYears = Array.from(new Set(rows.map(row => row.fiscalYear)))
		const companyIds = Array.from(
			new Set(rows.map(row => row.companyId).filter((value): value is string => Boolean(value)))
		)
		const periodRows =
			fiscalYears.length && companyIds.length
				? await this.db
						.select()
						.from(glPeriods)
						.where(
							and(
								inArray(glPeriods.fiscalYear, fiscalYears),
								inArray(glPeriods.companyId, companyIds)
							)
						)
				: []
		const periodByKey = new Map(
			periodRows.map(row => [`${row.companyId}:${row.fiscalYear}:${row.label}`, row] as const)
		)

		const currencyCodes = Array.from(
			new Set(rows.map(row => row.currencyCode).filter((value): value is string => Boolean(value)))
		)
		const currencyRows = currencyCodes.length
			? await this.db
					.select()
					.from(glCurrencies)
					.where(inArray(glCurrencies.currencyCode, currencyCodes))
			: []
		const currencyByCode = new Map(currencyRows.map(row => [row.currencyCode, row] as const))

		const dimensionNames = await this.resolveDimensionNames(rows, rows[0]?.companyId ?? "")
		const sourceDescriptions = await this.resolveJournalSourceDescriptions(rows)

		const linesByEntry = new Map<number, HydratedJournalLineRow[]>()
		for (const line of lineRows) {
			const existing = linesByEntry.get(line.entryId) ?? []
			existing.push(line)
			linesByEntry.set(line.entryId, existing)
		}

		return rows.map(row => {
			const lines = (linesByEntry.get(row.id) ?? []).map(line => ({
				id: line.id,
				lineNo: line.lineNo,
				accountId: line.accountId,
				accountCode: line.accountCode ?? "",
				accountTitle: line.accountTitle ?? "Unknown account",
				classification: line.classification,
				debitAmount: line.debitAmount,
				creditAmount: line.creditAmount,
				currencyAmount: line.currencyAmount,
				remarks: line.remarks,
			}))

			const totals = lines.reduce(
				(sum, line) => ({
					debit: sum.debit + Number(line.debitAmount),
					credit: sum.credit + Number(line.creditAmount),
				}),
				{ debit: 0, credit: 0 }
			)

			const period = periodByKey.get(`${row.companyId}:${row.fiscalYear}:${row.period}`)
			const currency = row.currencyCode ? currencyByCode.get(row.currencyCode) : null

			return {
				id: row.id,
				referenceNo: row.referenceNo,
				entryDate: this.formatDate(row.entryDate),
				description: row.description,
				sourceDescription: sourceDescriptions.get(`${row.companyId}:${row.id}`) ?? null,
				periodId: period?.id ?? null,
				period: row.period,
				currencyCode: row.currencyCode ?? null,
				currencyName: currency?.name ?? null,
				exchangeRate: row.exchangeRate,
				status: row.status as JournalEntryOutput["status"],
				fiscalYear: row.fiscalYear,
				totalDebit: totals.debit.toFixed(2),
				totalCredit: totals.credit.toFixed(2),
				notes: row.notes ?? null,
				isManual: row.isManual,
				reversedEntryId: row.reversedEntryId ?? null,
				source: this.buildSourceTrace(row, dimensionNames),
				createdAt: row.createdAt.toISOString(),
				updatedAt: row.updatedAt.toISOString(),
				lines,
			}
		})
	}

	/** Resolve display explanations without rewriting canonical posting descriptions. */
	private async resolveJournalSourceDescriptions(rows: JournalEntryRow[]) {
		const entryIdsByCompany = new Map<string, Set<number>>()
		for (const row of rows) {
			if (row.isManual !== false || !row.companyId) continue
			const ids = entryIdsByCompany.get(row.companyId) ?? new Set<number>()
			ids.add(row.id)
			entryIdsByCompany.set(row.companyId, ids)
		}
		const descriptions = new Map<string, string>()
		if (!entryIdsByCompany.size) return descriptions

		const linkedBooks = await this.db
			.select({
				companyId: looseleafSourceDocuments.companyId,
				entryId: looseleafSourceDocuments.canonicalJournalEntryId,
				description: looseleafSourceDocuments.description,
			})
			.from(looseleafSourceDocuments)
			.where(
				or(
					...Array.from(entryIdsByCompany, ([companyId, ids]) =>
						and(
							eq(looseleafSourceDocuments.companyId, companyId),
							inArray(looseleafSourceDocuments.canonicalJournalEntryId, [...ids])
						)
					)
				)
			)
		const candidates = new Map<string, Set<string>>()
		for (const book of linkedBooks) {
			if (!book.entryId || !entryIdsByCompany.get(book.companyId)?.has(book.entryId)) continue
			const description = book.description?.trim()
			if (!description) continue
			const key = `${book.companyId}:${book.entryId}`
			const values = candidates.get(key) ?? new Set<string>()
			values.add(description)
			candidates.set(key, values)
		}
		for (const [key, values] of candidates) {
			if (values.size === 1) descriptions.set(key, values.values().next().value!)
		}
		return descriptions
	}

	private buildSourceTrace(row: SourceTraceRow, names: DimensionNameMaps): SourceTrace {
		return {
			sourceModule: row.sourceModule ?? null,
			sourceDocumentType: row.sourceDocumentType ?? null,
			sourceDocumentId: row.sourceDocumentId ?? null,
			sourceReference: row.sourceReference ?? null,
			branchId: row.branchId ?? null,
			branchName: row.branchId ? (names.branches.get(row.branchId) ?? null) : null,
			terminalId: row.terminalId ?? null,
			terminalCode: row.terminalId ? (names.terminals.get(row.terminalId) ?? null) : null,
			customerId: row.customerId ?? null,
			customerName: row.customerId ? (names.customers.get(row.customerId) ?? null) : null,
			supplierId: row.supplierId ?? null,
			supplierName: row.supplierId ? (names.suppliers.get(row.supplierId) ?? null) : null,
		}
	}

	// Batch-resolve display names for the reporting dimensions referenced by a set of
	// entries, so the source trace can show branch/terminal/customer/supplier labels.
	private async resolveDimensionNames(
		rows: DimensionRefs[],
		companyId: string
	): Promise<DimensionNameMaps> {
		const collect = (values: Array<number | null>) =>
			Array.from(new Set(values.filter((value): value is number => typeof value === "number")))

		const branchIds = collect(rows.map(row => row.branchId))
		const terminalIds = collect(rows.map(row => row.terminalId))
		const customerIds = collect(rows.map(row => row.customerId))

		const [branchRows, terminalRows, customerRows, supplierRows] = await Promise.all([
			branchIds.length
				? this.db
						.select({ id: branches.id, name: branches.name })
						.from(branches)
						.where(and(inArray(branches.id, branchIds), eq(branches.companyId, companyId)))
				: Promise.resolve([] as Array<{ id: number; name: string }>),
			terminalIds.length
				? this.db
						.select({ id: posTerminals.id, code: posTerminals.terminalCode })
						.from(posTerminals)
						.innerJoin(branches, eq(branches.id, posTerminals.branchId))
						.where(and(inArray(posTerminals.id, terminalIds), eq(branches.companyId, companyId)))
				: Promise.resolve([] as Array<{ id: number; code: string }>),
			customerIds.length
				? this.db
						.select({ id: customers.id, name: customers.name })
						.from(customers)
						.where(and(inArray(customers.id, customerIds), eq(customers.companyId, companyId)))
				: Promise.resolve([] as Array<{ id: number; name: string }>),
			// This legacy table has no company ownership. Keep historical IDs, hide names until mapped.
			Promise.resolve([] as Array<{ id: number; name: string }>),
		])

		return {
			branches: new Map(branchRows.map(row => [row.id, row.name] as const)),
			terminals: new Map(terminalRows.map(row => [row.id, row.code] as const)),
			customers: new Map(customerRows.map(row => [row.id, row.name] as const)),
			suppliers: new Map(supplierRows.map(row => [row.id, row.name] as const)),
		}
	}

	private async getJournalLineRows(entryIds: number[]): Promise<HydratedJournalLineRow[]> {
		if (entryIds.length === 0) return []

		return this.db
			.select({
				id: glJournalEntryLines.id,
				entryId: glJournalEntryLines.entryId,
				lineNo: glJournalEntryLines.lineNo,
				accountId: glJournalEntryLines.accountId,
				accountCode: financeChartAccounts.accountCode,
				accountTitle: chartOfAccounts.accountName,
				classification: chartOfAccounts.accountType,
				debitAmount: glJournalEntryLines.debitAmount,
				creditAmount: glJournalEntryLines.creditAmount,
				currencyAmount: glJournalEntryLines.currencyAmount,
				remarks: glJournalEntryLines.remarks,
			})
			.from(glJournalEntryLines)
			.innerJoin(glJournalEntries, eq(glJournalEntries.id, glJournalEntryLines.entryId))
			.leftJoin(financeChartAccounts, eq(glJournalEntryLines.accountId, financeChartAccounts.id))
			.leftJoin(
				chartOfAccounts,
				and(
					eq(chartOfAccounts.companyId, glJournalEntries.companyId),
					eq(chartOfAccounts.accountCode, financeChartAccounts.accountCode)
				)
			)
			.where(inArray(glJournalEntryLines.entryId, entryIds))
			.orderBy(asc(glJournalEntryLines.entryId), asc(glJournalEntryLines.lineNo))
	}

	private async getPeriodRow(id: number) {
		const [row] = await this.db.select().from(glPeriods).where(eq(glPeriods.id, id)).limit(1)
		if (!row) throw new NotFoundException(`GL period #${id} not found.`)
		return row
	}

	private async getPeriodByLabel(fiscalYear: string, label: string, companyId: string) {
		const [row] = await this.db
			.select()
			.from(glPeriods)
			.where(
				and(
					eq(glPeriods.fiscalYear, fiscalYear),
					eq(glPeriods.label, label),
					eq(glPeriods.companyId, companyId)
				)
			)
			.limit(1)

		if (!row) {
			throw new NotFoundException(`GL period ${label} for fiscal year ${fiscalYear} was not found.`)
		}
		return row
	}

	private async assertJournalCompany(entry: JournalEntryRow, actorId?: string | null) {
		const companyId = await this.resolveUserCompanyId(actorId)
		if (!entry.companyId || entry.companyId !== companyId) {
			throw new NotFoundException(`Journal entry #${entry.id} not found.`)
		}
		return companyId
	}

	private async resolveUserCompanyId(userId?: string | null) {
		return (await requireCompanyActor(userId)).companyId
	}

	private async getCurrencyRow(currencyCode?: string) {
		if (currencyCode) {
			const [row] = await this.db
				.select()
				.from(glCurrencies)
				.where(eq(glCurrencies.currencyCode, currencyCode.trim().toUpperCase()))
				.limit(1)

			if (!row || !row.isActive) {
				throw new NotFoundException(
					`Currency ${currencyCode.trim().toUpperCase()} is not available.`
				)
			}
			return row
		}

		const [baseCurrency] = await this.db
			.select()
			.from(glCurrencies)
			.where(and(eq(glCurrencies.isBase, true), eq(glCurrencies.isActive, true)))
			.limit(1)

		if (!baseCurrency) {
			throw new NotFoundException("No active base currency is configured for the General Ledger.")
		}

		return baseCurrency
	}

	private async getCurrencyEntityRow(currencyCode: string) {
		const normalized = currencyCode.trim().toUpperCase()
		const [row] = await this.db
			.select()
			.from(glCurrencies)
			.where(eq(glCurrencies.currencyCode, normalized))
			.limit(1)

		if (!row) throw new NotFoundException(`Currency ${normalized} not found.`)
		return row
	}

	private async normalizeJournalLines(
		lines: JournalEntryLineInput[],
		exchangeRateToPhp: string,
		companyId: string
	): Promise<NormalizedJournalLine[]> {
		const exchangeRate = Number(this.normalizePositiveDecimal(exchangeRateToPhp, "Exchange rate"))
		const accountIds = Array.from(new Set(lines.map(line => line.accountId)))
		await this.ensureActiveAccounts(accountIds, companyId)

		return lines.map(line => {
			const debitAmount = Number(this.normalizeMoney(line.debitAmount, "Debit amount"))
			const creditAmount = Number(this.normalizeMoney(line.creditAmount, "Credit amount"))

			if ((debitAmount > 0 && creditAmount > 0) || (debitAmount <= 0 && creditAmount <= 0)) {
				throw new BadRequestException(
					"Each journal line must contain either a debit amount or a credit amount."
				)
			}

			const currencyAmount = debitAmount > 0 ? debitAmount : creditAmount
			return {
				accountId: line.accountId,
				debitAmount: (debitAmount * exchangeRate).toFixed(2),
				creditAmount: (creditAmount * exchangeRate).toFixed(2),
				currencyAmount: currencyAmount.toFixed(2),
				remarks: this.normalizeNullableText(line.remarks),
			}
		})
	}

	private ensureBalanced(lines: Array<{ debitAmount: string; creditAmount: string }>) {
		const totals = lines.reduce(
			(sum, line) => ({
				debit: sum.debit + Number(line.debitAmount),
				credit: sum.credit + Number(line.creditAmount),
			}),
			{ debit: 0, credit: 0 }
		)

		if (Math.abs(totals.debit - totals.credit) > 0.009) {
			throw new BadRequestException("Journal entries must be balanced before posting.")
		}
	}

	private async ensureActiveAccounts(accountIds: number[], companyId: string) {
		if (accountIds.length === 0) {
			throw new BadRequestException("At least one chart account is required.")
		}

		const rows = await this.db
			.select({
				id: financeChartAccounts.id,
				accountCode: financeChartAccounts.accountCode,
				isActive: financeChartAccounts.isActive,
			})
			.from(financeChartAccounts)
			.innerJoin(
				chartOfAccounts,
				and(
					eq(chartOfAccounts.accountCode, financeChartAccounts.accountCode),
					eq(chartOfAccounts.companyId, companyId),
					eq(chartOfAccounts.isPostingAccount, true),
					eq(chartOfAccounts.isActive, true)
				)
			)
			.where(inArray(financeChartAccounts.id, accountIds))

		if (rows.length !== accountIds.length) {
			throw new NotFoundException("One or more chart accounts could not be found.")
		}

		const inactiveAccount = rows.find(row => !row.isActive)
		if (inactiveAccount) {
			throw new BadRequestException(
				`Chart account ${inactiveAccount.accountCode} is inactive and cannot receive new postings.`
			)
		}
	}

	private async generateJournalReference(fiscalYear: string) {
		const rows = await this.db
			.select({ referenceNo: glJournalEntries.referenceNo })
			.from(glJournalEntries)
			.where(eq(glJournalEntries.fiscalYear, fiscalYear))

		const maxSuffix = rows.reduce((max, row) => {
			const suffix = Number(row.referenceNo.split("-").pop() ?? "0")
			return Number.isFinite(suffix) && suffix > max ? suffix : max
		}, 0)

		return `JE-${fiscalYear}-${String(maxSuffix + 1).padStart(4, "0")}`
	}

	private parseDate(value: string) {
		const date = new Date(`${value}T00:00:00.000Z`)
		if (Number.isNaN(date.getTime())) {
			throw new BadRequestException(`Invalid date value: ${value}`)
		}
		return date
	}

	/** Date filters cover complete Philippine calendar days, including timed source postings. */
	private parseFilterDate(value: string, endExclusive = false) {
		const date = this.parseDate(value)
		if (date.toISOString().slice(0, 10) !== value) {
			throw new BadRequestException(`Invalid date value: ${value}`)
		}
		const start = new Date(`${value}T00:00:00.000+08:00`)
		return endExclusive ? new Date(start.getTime() + 86_400_000) : start
	}

	private formatDate(date: Date) {
		return businessDateKey(date)
	}

	private toMonthBucket(date: Date) {
		return businessDateKey(date).slice(0, 7)
	}

	private normalizeMoney(value: string, label: string) {
		const parsed = Number(value)
		if (!Number.isFinite(parsed) || parsed < 0) {
			throw new BadRequestException(`${label} must be a valid non-negative number.`)
		}
		return parsed.toFixed(2)
	}

	private normalizePositiveDecimal(value: string, label: string) {
		const parsed = Number(value)
		if (!Number.isFinite(parsed) || parsed <= 0) {
			throw new BadRequestException(`${label} must be greater than zero.`)
		}
		return parsed.toFixed(6)
	}

	private normalizeNullableText(value: string | undefined) {
		const trimmed = value?.trim()
		return trimmed ? trimmed : null
	}
}
