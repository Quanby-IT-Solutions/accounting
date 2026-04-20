import {
	BadRequestException,
	ConflictException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { and, asc, desc, eq, gte, ilike, inArray, lte, or } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	financeChartAccounts,
	glCurrencies,
	glJournalEntries,
	glJournalEntryLines,
	glPeriods,
} from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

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

@Injectable()
export class GeneralLedgerService {
	private readonly db = createDBClient()

	async listChartAccounts(input: ChartAccountListInput): Promise<ChartAccountOutput[]> {
		const conditions = [
			input.search?.trim()
				? or(
						ilike(financeChartAccounts.accountCode, `%${input.search.trim()}%`),
						ilike(financeChartAccounts.title, `%${input.search.trim()}%`),
						ilike(financeChartAccounts.classification, `%${input.search.trim()}%`)
					)
				: undefined,
			input.classification
				? eq(financeChartAccounts.classification, input.classification)
				: undefined,
			input.isActive === undefined ? undefined : eq(financeChartAccounts.isActive, input.isActive),
		].filter(Boolean)

		const query = this.db.select().from(financeChartAccounts)
		const rows =
			conditions.length > 0
				? await query.where(and(...conditions)).orderBy(asc(financeChartAccounts.accountCode))
				: await query.orderBy(asc(financeChartAccounts.accountCode))

		return rows.map(row => this.mapChartAccount(row))
	}

	async createChartAccount(input: ChartAccountCreateInput): Promise<ChartAccountOutput> {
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
				isActive: input.isActive ?? true,
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) throw new ConflictException("Failed to create chart account.")
		return this.mapChartAccount(created)
	}

	async updateChartAccount(input: ChartAccountUpdateInput): Promise<ChartAccountOutput> {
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
				isActive: input.isActive ?? existing.isActive,
				updatedAt: new Date(),
			})
			.where(eq(financeChartAccounts.id, input.id))
			.returning()

		if (!updated) throw new NotFoundException(`Chart account #${input.id} not found.`)
		return this.mapChartAccount(updated)
	}

	async deactivateChartAccount(id: number): Promise<ChartAccountOutput> {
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

	async listJournalEntries(input: JournalEntryListInput): Promise<JournalEntryOutput[]> {
		const periodFilter = input.periodId ? await this.getPeriodRow(input.periodId) : null
		const conditions = [
			input.status ? eq(glJournalEntries.status, input.status) : undefined,
			input.fiscalYear ? eq(glJournalEntries.fiscalYear, input.fiscalYear) : undefined,
			periodFilter ? eq(glJournalEntries.period, periodFilter.label) : undefined,
		].filter(Boolean)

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
				entry.period,
				entry.currencyCode ?? "",
				entry.currencyName ?? "",
				entry.status,
				...entry.lines.flatMap(line => [line.accountCode, line.accountTitle, line.remarks ?? ""]),
			]
				.join(" ")
				.toLowerCase()

			return haystack.includes(search)
		})
	}

	async createJournalEntry(input: JournalEntryCreateInput): Promise<JournalEntryOutput> {
		const period = await this.getPeriodRow(input.periodId)
		const currency = await this.getCurrencyRow(input.currencyCode)
		const normalizedLines = await this.normalizeJournalLines(
			input.lines,
			currency.exchangeRateToPhp
		)
		this.ensureBalanced(normalizedLines)

		const referenceNo = await this.generateJournalReference(period.fiscalYear)
		const now = new Date()

		const createdId = await this.db.transaction(async tx => {
			const [created] = await tx
				.insert(glJournalEntries)
				.values({
					entryDate: this.parseDate(input.entryDate),
					description: input.description.trim(),
					referenceNo,
					period: period.label,
					currencyCode: currency.currencyCode,
					exchangeRate: currency.exchangeRateToPhp,
					status: "Draft",
					fiscalYear: period.fiscalYear,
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

			return created.id
		})

		return this.getJournalEntry(createdId)
	}

	async updateJournalEntry(input: JournalEntryUpdateInput): Promise<JournalEntryOutput> {
		const existing = await this.getJournalEntryRow(input.id)
		if (existing.status === "Posted") {
			throw new BadRequestException("Posted journal entries cannot be edited.")
		}

		const period = await this.getPeriodRow(input.periodId)
		const currency = await this.getCurrencyRow(input.currencyCode)
		const normalizedLines = await this.normalizeJournalLines(
			input.lines,
			currency.exchangeRateToPhp
		)
		this.ensureBalanced(normalizedLines)

		const now = new Date()

		await this.db.transaction(async tx => {
			await tx
				.update(glJournalEntries)
				.set({
					entryDate: this.parseDate(input.entryDate),
					description: input.description.trim(),
					period: period.label,
					currencyCode: currency.currencyCode,
					exchangeRate: currency.exchangeRateToPhp,
					fiscalYear: period.fiscalYear,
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

		return this.getJournalEntry(input.id)
	}

	async postJournalEntry(id: number, updatedById?: string): Promise<JournalEntryOutput> {
		const entry = await this.getJournalEntryRow(id)
		if (entry.status === "Posted") {
			throw new BadRequestException("Journal entry is already posted.")
		}

		const period = await this.getPeriodByLabel(entry.fiscalYear, entry.period)
		if (period.status === "Closed") {
			throw new BadRequestException("Cannot post a journal entry to a closed period.")
		}

		const lines = await this.getJournalLineRows([id])
		const activeAccountIds = lines
			.map(line => line.accountId)
			.filter((value): value is number => typeof value === "number")
		await this.ensureActiveAccounts(activeAccountIds)
		this.ensureBalanced(
			lines.map(line => ({
				accountId: line.accountId ?? 0,
				debitAmount: line.debitAmount,
				creditAmount: line.creditAmount,
				currencyAmount: line.currencyAmount,
				remarks: line.remarks,
			}))
		)

		await this.db
			.update(glJournalEntries)
			.set({
				status: "Posted",
				updatedAt: new Date(),
				createdById: updatedById ?? entry.createdById,
			})
			.where(eq(glJournalEntries.id, id))

		return this.getJournalEntry(id)
	}

	async deleteJournalEntry(id: number) {
		const entry = await this.getJournalEntryRow(id)
		if (entry.status === "Posted") {
			throw new BadRequestException("Posted journal entries cannot be deleted.")
		}

		await this.db.delete(glJournalEntries).where(eq(glJournalEntries.id, id))
	}

	async listPeriods(input: PeriodListInput): Promise<PeriodOutput[]> {
		const rows = input.fiscalYear
			? await this.db
					.select()
					.from(glPeriods)
					.where(eq(glPeriods.fiscalYear, input.fiscalYear))
					.orderBy(desc(glPeriods.fiscalYear), asc(glPeriods.periodNo))
			: await this.db
					.select()
					.from(glPeriods)
					.orderBy(desc(glPeriods.fiscalYear), asc(glPeriods.periodNo))

		return rows.map(row => this.mapPeriod(row))
	}

	async createPeriod(input: PeriodCreateInput): Promise<PeriodOutput> {
		const [existing] = await this.db
			.select({ id: glPeriods.id })
			.from(glPeriods)
			.where(
				and(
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

	async openPeriod(id: number): Promise<PeriodOutput> {
		await this.getPeriodRow(id)
		const [updated] = await this.db
			.update(glPeriods)
			.set({ status: "Open", closedAt: null, closedById: null, updatedAt: new Date() })
			.where(eq(glPeriods.id, id))
			.returning()

		if (!updated) throw new NotFoundException(`GL period #${id} not found.`)
		return this.mapPeriod(updated)
	}

	async closePeriod(id: number, updatedById?: string): Promise<PeriodOutput> {
		await this.getPeriodRow(id)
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

	async createCurrency(input: CurrencyCreateInput): Promise<CurrencyOutput> {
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

	async updateCurrency(input: CurrencyUpdateInput): Promise<CurrencyOutput> {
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

	async deleteCurrency(currencyCode: string) {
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
		input: AccountBalanceTrendInput
	): Promise<AccountBalanceTrendOutput[]> {
		const conditions = [
			eq(glJournalEntries.status, "Posted"),
			input.startDate
				? gte(glJournalEntries.entryDate, this.parseDate(input.startDate))
				: undefined,
			input.endDate ? lte(glJournalEntries.entryDate, this.parseDate(input.endDate)) : undefined,
			input.classification
				? eq(financeChartAccounts.classification, input.classification)
				: undefined,
		].filter(Boolean)

		const rows = await this.db
			.select({
				entryDate: glJournalEntries.entryDate,
				accountId: glJournalEntryLines.accountId,
				accountCode: financeChartAccounts.accountCode,
				title: financeChartAccounts.title,
				classification: financeChartAccounts.classification,
				debitAmount: glJournalEntryLines.debitAmount,
				creditAmount: glJournalEntryLines.creditAmount,
			})
			.from(glJournalEntryLines)
			.innerJoin(glJournalEntries, eq(glJournalEntryLines.entryId, glJournalEntries.id))
			.leftJoin(financeChartAccounts, eq(glJournalEntryLines.accountId, financeChartAccounts.id))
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

	private mapChartAccount(row: ChartAccountRow): ChartAccountOutput {
		return {
			id: row.id,
			accountCode: row.accountCode,
			title: row.title,
			classification: row.classification,
			isActive: row.isActive,
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
		}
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

	private async getJournalEntryRow(id: number) {
		const [row] = await this.db
			.select()
			.from(glJournalEntries)
			.where(eq(glJournalEntries.id, id))
			.limit(1)

		if (!row) throw new NotFoundException(`Journal entry #${id} not found.`)
		return row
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
		const periodRows = fiscalYears.length
			? await this.db.select().from(glPeriods).where(inArray(glPeriods.fiscalYear, fiscalYears))
			: []
		const periodByKey = new Map(
			periodRows.map(row => [`${row.fiscalYear}:${row.label}`, row] as const)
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

			const period = periodByKey.get(`${row.fiscalYear}:${row.period}`)
			const currency = row.currencyCode ? currencyByCode.get(row.currencyCode) : null

			return {
				id: row.id,
				referenceNo: row.referenceNo,
				entryDate: this.formatDate(row.entryDate),
				description: row.description,
				periodId: period?.id ?? null,
				period: row.period,
				currencyCode: row.currencyCode ?? null,
				currencyName: currency?.name ?? null,
				exchangeRate: row.exchangeRate,
				status: row.status as JournalEntryOutput["status"],
				fiscalYear: row.fiscalYear,
				totalDebit: totals.debit.toFixed(2),
				totalCredit: totals.credit.toFixed(2),
				createdAt: row.createdAt.toISOString(),
				updatedAt: row.updatedAt.toISOString(),
				lines,
			}
		})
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
				accountTitle: financeChartAccounts.title,
				classification: financeChartAccounts.classification,
				debitAmount: glJournalEntryLines.debitAmount,
				creditAmount: glJournalEntryLines.creditAmount,
				currencyAmount: glJournalEntryLines.currencyAmount,
				remarks: glJournalEntryLines.remarks,
			})
			.from(glJournalEntryLines)
			.leftJoin(financeChartAccounts, eq(glJournalEntryLines.accountId, financeChartAccounts.id))
			.where(inArray(glJournalEntryLines.entryId, entryIds))
			.orderBy(asc(glJournalEntryLines.entryId), asc(glJournalEntryLines.lineNo))
	}

	private async getPeriodRow(id: number) {
		const [row] = await this.db.select().from(glPeriods).where(eq(glPeriods.id, id)).limit(1)
		if (!row) throw new NotFoundException(`GL period #${id} not found.`)
		return row
	}

	private async getPeriodByLabel(fiscalYear: string, label: string) {
		const [row] = await this.db
			.select()
			.from(glPeriods)
			.where(and(eq(glPeriods.fiscalYear, fiscalYear), eq(glPeriods.label, label)))
			.limit(1)

		if (!row) {
			throw new NotFoundException(`GL period ${label} for fiscal year ${fiscalYear} was not found.`)
		}
		return row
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
		exchangeRateToPhp: string
	): Promise<NormalizedJournalLine[]> {
		const exchangeRate = Number(this.normalizePositiveDecimal(exchangeRateToPhp, "Exchange rate"))
		const accountIds = Array.from(new Set(lines.map(line => line.accountId)))
		await this.ensureActiveAccounts(accountIds)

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

	private async ensureActiveAccounts(accountIds: number[]) {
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

	private formatDate(date: Date) {
		return date.toISOString().slice(0, 10)
	}

	private toMonthBucket(date: Date) {
		return date.toISOString().slice(0, 7)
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
