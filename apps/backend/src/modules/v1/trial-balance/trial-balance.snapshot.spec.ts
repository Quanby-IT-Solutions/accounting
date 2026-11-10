import { BadRequestException } from "@nestjs/common"

import { createDBClient } from "@repo/db/client"
import { trialBalanceRunLedgerLines, trialBalanceRunLines, trialBalanceRuns } from "@repo/db/schema"

import { buildTrialBalanceXlsxBase64 } from "./trial-balance-document"
import {
	calculateBalances,
	calculateSnapshotLedger,
	reportingDateRange,
	reportingSourceFingerprint,
	type ReportingAccount,
	type ReportingLedgerLine,
	type SnapshotLedgerRow,
} from "./trial-balance.calculation"
import { TrialBalanceService } from "./trial-balance.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("./trial-balance-document", () => ({
	buildTrialBalanceXlsxBase64: jest.fn(),
	buildTrialBalancePdfBase64: jest.fn(),
}))

const account: ReportingAccount = {
	accountId: 1,
	accountCode: "1010",
	accountName: "Cash",
	classification: "asset",
	normalBalance: "debit",
}
const source = (
	lineId: number,
	date: string,
	debit: string,
	credit = "0.00"
): ReportingLedgerLine => ({
	...account,
	lineId,
	entryId: lineId,
	lineNo: 1,
	entryDate: new Date(date),
	referenceNo: `JE-${lineId}`,
	description: "Posting",
	sourceModule: "general-journal",
	sourceDocumentType: "manual-journal",
	sourceRecordId: null,
	entryStatus: "Posted",
	debitAmount: debit,
	creditAmount: credit,
})
const saved = (row: ReportingLedgerLine): SnapshotLedgerRow => ({
	...row,
	sourceLineId: row.lineId,
	lineNo: row.lineNo!,
	sourceRecordId: row.sourceRecordId ?? null,
})

describe("annual Trial Balance snapshot calculations", () => {
	it("uses the full Manila year including leap day and exact December cutoff", () => {
		const range = reportingDateRange("2024")
		expect(range.start.toISOString()).toBe("2023-12-31T16:00:00.000Z")
		expect(range.end.toISOString()).toBe("2024-12-31T15:59:59.999Z")
		const result = calculateBalances(
			[account, { ...account, accountCode: "UNUSED" }],
			[
				source(1, "2023-12-31T23:59:59+08:00", "10.00"),
				source(2, "2024-01-01T00:00:00+08:00", "0.10"),
				source(3, "2024-02-29T12:00:00+08:00", "0.20"),
				source(4, "2024-12-31T23:59:59.999+08:00", "0.30"),
				source(5, "2025-01-01T00:00:00+08:00", "999.00"),
			],
			range.start,
			range.end
		)
		expect(result.lines.find(row => row.accountCode === "1010")).toMatchObject({
			beginningBalance: "10.00",
			periodDebit: "0.60",
			endingDebit: "10.60",
		})
		expect(result.lines.find(row => row.accountCode === "UNUSED")?.endingDebit).toBe("0.00")
		expect(result.sourceLineCount).toBe(3)
	})
	it("rejects malformed years/months instead of silently using the current year", () => {
		expect(() => reportingDateRange("invalid")).toThrow(RangeError)
		expect(() => reportingDateRange("1899")).toThrow(RangeError)
		expect(() => reportingDateRange("2026", 13)).toThrow(RangeError)
		expect(reportingDateRange("9999").end.getUTCFullYear()).toBe(9999)
	})
	it("rolls opening and preceding months forward without changing stored rows", () => {
		const rows = [
			saved(source(1, "2026-01-05T12:00:00+08:00", "0.10")),
			saved(source(2, "2026-02-03T12:00:00+08:00", "0.20")),
			saved(source(3, "2026-03-01T00:00:00+08:00", "100.00")),
		]
		const original = JSON.stringify(rows)
		const range = reportingDateRange("2026", 2)
		const result = calculateSnapshotLedger(
			{ beginningBalance: "10.00", beginningBalanceSide: "credit" },
			rows,
			range.start,
			range.end
		)
		expect(result).toMatchObject({
			beginningBalance: "-9.90",
			totalDebit: "0.20",
			totalCredit: "0.00",
			endingBalance: "-9.70",
		})
		expect(result.lines).toHaveLength(1)
		expect(result.lines[0]?.runningBalance).toBe("-9.70")
		expect(JSON.stringify(rows)).toBe(original)
	})
	it("fingerprints prior history, source attribution, and company account metadata", () => {
		const first = source(1, "2025-01-01T00:00:00+08:00", "1.00")
		const second = source(2, "2026-01-01T00:00:00+08:00", "2.00")
		const fingerprint = reportingSourceFingerprint([account], [first, second])
		expect(reportingSourceFingerprint([account], [second, first])).toBe(fingerprint)
		expect(
			reportingSourceFingerprint([account], [{ ...first, debitAmount: "1.01" }, second])
		).not.toBe(fingerprint)
		expect(
			reportingSourceFingerprint([{ ...account, accountName: "Remapped cash" }], [first, second])
		).not.toBe(fingerprint)
		expect(
			reportingSourceFingerprint([account], [{ ...first, sourceRecordId: "corrected" }, second])
		).not.toBe(fingerprint)
	})
})

function resultQuery(rows: unknown[]) {
	const chain: any = { then: (resolve: any) => Promise.resolve(rows).then(resolve) }
	for (const key of ["from", "where", "orderBy", "for", "limit"]) chain[key] = jest.fn(() => chain)
	return chain
}

describe("annual finalization coverage and stale sources", () => {
	it.each([true, false])(
		"maps only known renderer validation errors to bad requests (%s)",
		async known => {
			const db: any = { transaction: jest.fn() }
			jest.mocked(createDBClient).mockReturnValue(db)
			const service = new TrialBalanceService()
			jest.spyOn(service as any, "resolveUserId").mockResolvedValue("actor-a")
			jest
				.spyOn(service as any, "getRunRow")
				.mockResolvedValue({ id: 1, ledgerSnapshotAvailable: false })
			jest
				.spyOn(service as any, "hydrateRun")
				.mockResolvedValue({
					companyName: "Company A",
					reportScope: "annual",
					fiscalYear: "2026",
					runNo: "TB-2026",
					lines: [],
				})
			const message = known
				? "Amount exceeds Excel's safe two-decimal numeric precision. Use CSV or PDF."
				: "Unexpected rendering failure"
			const failure = known ? new RangeError(message) : new Error(message)
			jest.mocked(buildTrialBalanceXlsxBase64).mockRejectedValueOnce(failure)
			const operation = service.exportRun({ id: 1, format: "xlsx" }, "actor-a")
			if (known) {
				await expect(operation).rejects.toThrow(BadRequestException)
				await expect(operation).rejects.toThrow(message)
			} else await expect(operation).rejects.toBe(failure)
			expect(db.transaction).not.toHaveBeenCalled()
		}
	)
	it("exports compact exact snapshot balances and escapes spreadsheet formula labels", () => {
		jest.mocked(createDBClient).mockReturnValue({} as any)
		const service = new TrialBalanceService()
		const csv = (service as any).toCsv({
			companyName: "Company A",
			currencyCode: "PHP",
			reportScope: "annual",
			periodStart: "2026-01-01",
			periodEnd: "2026-12-31",
			runNo: "TB-2026",
			lines: [
				{
					accountCode: "1010",
					accountName: "=malicious-label",
					endingDebit: "0.30",
					endingCredit: "0.00",
				},
			],
			totalDebit: "0.30",
			totalCredit: "0.00",
			variance: "0.30",
		})
		expect(csv).toContain("Account Code,Account Name,Debit,Credit")
		expect(csv).toContain("1010,'=malicious-label,0.30,0.00")
		expect(csv).toContain("TOTAL,,0.30,0.00")
		expect(csv).toContain("DIFFERENCE,,0.30,")
	})
	it.each(["unreviewed", "stale", "unmapped"])(
		"blocks %s final exports before updating or auditing a run",
		async reason => {
			const tx: any = { update: jest.fn() }
			const db: any = { transaction: jest.fn((fn: any) => fn(tx)) }
			jest.mocked(createDBClient).mockReturnValue(db)
			const service = new TrialBalanceService()
			const range = reportingDateRange("2026")
			const run = {
				id: 1,
				companyId: "company-a",
				companyName: "Company A",
				reportScope: "annual",
				fiscalYear: "2026",
				periodId: null,
				periodEnd: range.end,
				status: reason === "unreviewed" ? "generated" : "reviewed",
				isBalanced: true,
				ledgerSnapshotAvailable: true,
				sourceFingerprint: "old",
			}
			jest.spyOn(service as any, "resolveUserId").mockResolvedValue("actor-a")
			jest.spyOn(service as any, "getRunRow").mockResolvedValue(run)
			jest.spyOn(service as any, "hydrateRun").mockResolvedValue({
				...run,
				currencyCode: "PHP",
				runNo: "TB-2026",
				periodStart: "2026-01-01",
				periodEnd: "2026-12-31",
				lines: [],
				totalDebit: "0.00",
				totalCredit: "0.00",
				variance: "0.00",
			})
			jest.spyOn(service as any, "savedLedgerRows").mockResolvedValue([])
			jest.spyOn(service as any, "assertPeriodsClosed").mockResolvedValue(undefined)
			jest.spyOn(service as any, "reportingSource").mockResolvedValue({
				accounts: [account],
				rows: reason === "unmapped" ? [source(1, "2026-01-01T00:00:00+08:00", "1.00")] : [],
			})
			const audit = jest.spyOn(service as any, "writeAudit").mockResolvedValue(undefined)
			await expect(
				service.exportRun({ id: 1, format: "csv", final: true, exportedById: "spoofed" }, "actor-a")
			).rejects.toThrow(
				reason === "unreviewed"
					? "Review the Trial Balance"
					: reason === "stale"
						? "source ledger or account mapping changed"
						: "Repair unmapped company chart accounts"
			)
			expect(tx.update).not.toHaveBeenCalled()
			expect(audit).not.toHaveBeenCalled()
		}
	)
	it("serves immutable month detail and keeps reconciliation against the full saved report", async () => {
		const range = reportingDateRange("2026")
		const line = {
			id: 2,
			...account,
			beginningBalance: "0.00",
			beginningBalanceSide: "zero",
			endingDebit: "30.00",
			endingCredit: "0.00",
		}
		const tx = { select: jest.fn(() => resultQuery([line])) }
		const db: any = { transaction: jest.fn((fn: any) => fn(tx)) }
		jest.mocked(createDBClient).mockReturnValue(db)
		const service = new TrialBalanceService()
		jest.spyOn(service as any, "getRunRow").mockResolvedValue({
			id: 1,
			fiscalYear: "2026",
			companyId: "company-a",
			periodStart: range.start,
			periodEnd: range.end,
			ledgerSnapshotAvailable: true,
		})
		const rows = [
			{ ...saved(source(1, "2026-01-05T12:00:00+08:00", "10.00")), id: 101 },
			{ ...saved(source(2, "2026-02-05T12:00:00+08:00", "20.00")), id: 102 },
		]
		jest.spyOn(service as any, "savedLedgerRows").mockResolvedValue(rows)
		jest.spyOn(service as any, "isStale").mockResolvedValue(true)
		const result = await service.ledger({ runId: 1, lineId: 2, month: 1 }, "actor-a")
		expect(result).toMatchObject({
			status: "stale",
			openingBalance: "0.00",
			closingBalance: "10.00",
			controlDebit: "30.00",
			difference: "0.00",
			isReconciled: true,
		})
		expect(result.entries).toHaveLength(1)
		expect(result.entries[0]).toMatchObject({
			id: 101,
			sourceLineId: 1,
			date: "2026-01-05",
			debit: "10.00",
			runningBalance: "10.00",
		})
		expect(result.months).toHaveLength(12)
		expect(result.months[1]).toMatchObject({
			month: 2,
			openingBalance: "10.00",
			closingBalance: "30.00",
		})
		expect(db.transaction).toHaveBeenCalledWith(expect.any(Function), {
			isolationLevel: "repeatable read",
			accessMode: "read only",
		})
	})
	it("does not fabricate live ledger detail for a legacy run", async () => {
		const range = reportingDateRange("2026")
		const line = {
			id: 2,
			...account,
			beginningBalance: "0.00",
			beginningBalanceSide: "zero",
			endingDebit: "10.00",
			endingCredit: "0.00",
		}
		const tx = { select: jest.fn(() => resultQuery([line])) }
		jest.mocked(createDBClient).mockReturnValue({ transaction: (fn: any) => fn(tx) } as any)
		const service = new TrialBalanceService()
		jest.spyOn(service as any, "getRunRow").mockResolvedValue({
			id: 1,
			fiscalYear: "2026",
			periodStart: range.start,
			periodEnd: range.end,
			ledgerSnapshotAvailable: false,
		})
		const savedRows = jest.spyOn(service as any, "savedLedgerRows")
		const stale = jest.spyOn(service as any, "isStale")
		const result = await service.ledger({ runId: 1, lineId: 2 }, "actor-a")
		expect(result).toMatchObject({
			status: "unavailable",
			difference: null,
			isReconciled: false,
			entries: [],
			months: [],
		})
		expect(savedRows).not.toHaveBeenCalled()
		expect(stale).not.toHaveBeenCalled()
	})
	it("captures annual account totals and only in-year immutable ledger rows in the same transaction", async () => {
		const values = new Map<unknown, unknown[]>()
		const tx: any = {
			select: jest.fn(() => resultQuery([{ name: "Company A" }])),
			insert: jest.fn(table => ({
				values: (rows: unknown) => {
					values.set(table, Array.isArray(rows) ? rows : [rows])
					return {
						returning: async () => [{ id: 9 }],
						then: (resolve: any) => Promise.resolve([]).then(resolve),
					}
				},
			})),
		}
		const db: any = { transaction: jest.fn((fn: any) => fn(tx)) }
		jest.mocked(createDBClient).mockReturnValue(db)
		const service = new TrialBalanceService()
		jest.spyOn(service as any, "resolveUserId").mockResolvedValue("actor-a")
		jest.spyOn(service as any, "resolveCompanyId").mockResolvedValue("company-a")
		const rows = [
			source(1, "2025-12-31T23:59:59+08:00", "10.00"),
			source(2, "2026-01-01T00:00:00+08:00", "0.10"),
		]
		const sourceRead = jest
			.spyOn(service as any, "reportingSource")
			.mockResolvedValue({ accounts: [account], rows })
		jest.spyOn(service as any, "writeAudit").mockResolvedValue(undefined)
		jest.spyOn(service, "get").mockResolvedValue({ id: 9 } as any)
		await service.generate({ reportScope: "annual", fiscalYear: "2026", mode: "draft" }, "actor-a")
		expect(db.transaction).toHaveBeenCalledWith(expect.any(Function), {
			isolationLevel: "repeatable read",
		})
		expect(sourceRead).toHaveBeenCalledWith("company-a", reportingDateRange("2026").end, tx)
		expect(values.get(trialBalanceRuns)?.[0]).toMatchObject({
			reportScope: "annual",
			companyName: "Company A",
			periodId: null,
			ledgerSnapshotAvailable: true,
			totalDebit: "10.10",
		})
		expect(values.get(trialBalanceRunLines)?.[0]).toMatchObject({
			beginningBalance: "10.00",
			endingDebit: "10.10",
		})
		expect(values.get(trialBalanceRunLedgerLines)).toHaveLength(1)
		expect(values.get(trialBalanceRunLedgerLines)?.[0]).toMatchObject({
			sourceLineId: 2,
			debitAmount: "0.10",
		})
	})
	it.each(["missing", "open", "complete"])(
		"requires all 12 closed company periods (%s)",
		async state => {
			const rows = Array.from({ length: state === "missing" ? 11 : 12 }, (_, index) => ({
				periodNo: index + 1,
				status: state === "open" && index === 8 ? "Open" : "Closed",
			}))
			const query = resultQuery(rows)
			const db = { select: jest.fn(() => query) }
			jest.mocked(createDBClient).mockReturnValue(db as any)
			const service = new TrialBalanceService()
			const operation = (service as any).assertPeriodsClosed(
				"company-a",
				"2026",
				"annual",
				null,
				db
			)
			if (state === "complete") await expect(operation).resolves.toBeUndefined()
			else await expect(operation).rejects.toThrow(BadRequestException)
			expect(query.for).toHaveBeenCalledWith("share")
		}
	)
	it("detects a backdated source change without mutating the saved fingerprint", async () => {
		jest.mocked(createDBClient).mockReturnValue({} as any)
		const service = new TrialBalanceService()
		const rows = [source(1, "2025-01-01T00:00:00+08:00", "100.00")]
		const run = {
			companyId: "company-a",
			periodEnd: reportingDateRange("2026").end,
			sourceFingerprint: reportingSourceFingerprint([account], rows),
		}
		const read = jest
			.spyOn(service as any, "reportingSource")
			.mockResolvedValue({ accounts: [account], rows })
		await expect((service as any).isStale(run)).resolves.toBe(false)
		read.mockResolvedValue({
			accounts: [account],
			rows: [...rows, source(2, "2025-12-01T00:00:00+08:00", "10.00")],
		})
		await expect((service as any).isStale(run)).resolves.toBe(true)
		expect(run.sourceFingerprint).toBe(reportingSourceFingerprint([account], rows))
	})
	it("blocks missing company account metadata for official/final reports", () => {
		jest.mocked(createDBClient).mockReturnValue({} as any)
		const service = new TrialBalanceService()
		expect(() =>
			(service as any).assertOfficialMappings([source(1, "2026-01-01T00:00:00+08:00", "1.00")])
		).toThrow("Repair unmapped company chart accounts")
		expect(() =>
			(service as any).assertOfficialMappings([
				{ ...source(1, "2026-01-01T00:00:00+08:00", "1.00"), primaryAccountId: 3 },
			])
		).not.toThrow()
	})
})
