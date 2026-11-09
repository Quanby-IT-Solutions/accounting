import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { sql, type SQL } from "drizzle-orm"

import {
	COMPANY_BI_DATASETS,
	CompanyBiDefinitionSchema,
	CompanyBiExportInputSchema,
	CompanyBiRecordsQuerySchema,
	createDefaultCompanyBiDefinition,
	getCompanyBiDataset,
	SaveCompanyBiDefinitionSchema,
	type CompanyBiDataset,
	type CompanyBiDatasetKey,
	type CompanyBiDefinitionResponse,
	type CompanyBiExportInput,
	type CompanyBiExportResponse,
	type CompanyBiFilters,
	type CompanyBiRecordsQuery,
	type CompanyBiRecordsResponse,
	type CompanyBiSnapshot,
	type SaveCompanyBiDefinition,
} from "@repo/contracts/company-bi"
import { createDBClient, type DBClient } from "@repo/db/client"

import { requireCompanyActor } from "@/common/security/actor-policy"
import { assertActionPageAccess } from "@/common/security/page-access"

import {
	companyBiAccountAggregateSql,
	companyBiCollectionAggregateSql,
	companyBiCollectionRecordsSql,
	companyBiLedgerAggregateSql,
	companyBiLedgerRecordsSql,
	companyBiRange,
	companyBiSeries,
} from "./company-bi.model"

type Actor = Awaited<ReturnType<typeof requireCompanyActor>>
type Runner = Pick<DBClient, "execute">
type DatasetRows = CompanyBiDataset["rows"]
type Summary = {
	value: string
	previous: string
	change: string
	percent: number | null
	count: number
}
type LedgerAggregate = {
	availability: { income: boolean; expense: boolean; receivables: boolean; payables: boolean }
	periodIssues: number
	currentIssues: number
	summary: Record<"revenue" | "expenses" | "profit" | "receivables" | "payables", Summary>
	trend: DatasetRows
	accounts: DatasetRows
	customers: DatasetRows
	branches: DatasetRows
}
type CollectionAggregate = Summary & { issues: number; trend: DatasetRows }
type DefinitionRow = { definition: unknown; revision: number; updated_at: Date | string }
type RawRecords = {
	total: number
	aggregate_total: string
	rows: Array<Omit<CompanyBiRecordsResponse["rows"][number], "sourceHref">>
}

function iso(value: Date | string) {
	return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function safeDefinition(value: unknown) {
	const parsed = CompanyBiDefinitionSchema.safeParse(value)
	if (!parsed.success)
		throw new BadRequestException(
			"The saved dashboard contains invalid widget configuration. Ask a company administrator to restore it."
		)
	return parsed.data
}

function availableDataset(
	key: CompanyBiDatasetKey,
	total: string,
	count: number,
	rows: DatasetRows,
	series: CompanyBiDataset["series"],
	comparison: CompanyBiDataset["comparison"],
	detail?: string
): CompanyBiDataset {
	const catalog = getCompanyBiDataset(key)
	return {
		key,
		label: catalog.label,
		current: catalog.current,
		status: count > 0 ? "ready" : "empty",
		detail: detail ?? catalog.description,
		series,
		rows,
		total,
		comparison,
	}
}

function unavailableDataset(key: CompanyBiDatasetKey, detail: string): CompanyBiDataset {
	const catalog = getCompanyBiDataset(key)
	return {
		key,
		label: catalog.label,
		current: catalog.current,
		status: "unavailable",
		detail,
		series: [],
		rows: [],
		total: null,
		comparison: null,
	}
}

/** No monetary arithmetic is performed here: all sums and differences are SQL numeric. */
export function assembleCompanyBiDatasets(
	ledger: LedgerAggregate,
	collections: CollectionAggregate
): CompanyBiDataset[] {
	const output = new Map<CompanyBiDatasetKey, CompanyBiDataset>()
	const periodComplete = ledger.periodIssues === 0
	const ledgerIssue =
		"Posted ledger lines cannot all be matched to the company chart of accounts, or contain invalid amounts. Complete the account mappings before using this total."
	const incomeReady = ledger.availability.income && periodComplete
	const expenseReady = ledger.availability.expense && periodComplete
	for (const key of ["revenue", "expenses", "profit", "receivables", "payables"] as const) {
		const current = key === "receivables" || key === "payables"
		const mapped =
			key === "revenue"
				? ledger.availability.income
				: key === "expenses"
					? ledger.availability.expense
					: key === "profit"
						? ledger.availability.income && ledger.availability.expense
						: ledger.availability[key]
		if (!mapped || (current ? ledger.currentIssues > 0 : !periodComplete)) {
			output.set(
				key,
				unavailableDataset(
					key,
					!mapped
						? `The company's ${key === "receivables" ? "receivables control account (1100)" : key === "payables" ? "payables control accounts (2000 or 2110)" : `${key === "profit" ? "income and expense" : key === "revenue" ? "income" : "expense"} account mappings`} are not available.`
						: ledgerIssue
				)
			)
			continue
		}
		const summary = ledger.summary[key]
		output.set(
			key,
			availableDataset(
				key,
				summary.value,
				summary.count,
				[{ key: "total", label: getCompanyBiDataset(key).label, values: { value: summary.value } }],
				[{ key: "value", label: getCompanyBiDataset(key).label }],
				current
					? null
					: { previous: summary.previous, change: summary.change, percent: summary.percent }
			)
		)
	}
	const incomeUnavailable = !ledger.availability.income
		? "No company income account mapping is available."
		: ledgerIssue
	const expenseUnavailable = !ledger.availability.expense
		? "No company expense account mapping is available."
		: ledgerIssue
	output.set(
		"profitability-trend",
		incomeReady && expenseReady
			? availableDataset(
					"profitability-trend",
					ledger.summary.profit.value,
					ledger.summary.profit.count,
					ledger.trend,
					[
						{ key: "revenue", label: "Revenue" },
						{ key: "expenses", label: "Expenses" },
						{ key: "profit", label: "Net profit" },
					],
					null
				)
			: unavailableDataset(
					"profitability-trend",
					!incomeReady ? incomeUnavailable : expenseUnavailable
				)
	)
	for (const [key, rows, summary, ready, issue] of [
		[
			"expenses-by-account",
			ledger.accounts,
			ledger.summary.expenses,
			expenseReady,
			expenseUnavailable,
		],
		[
			"revenue-by-customer",
			ledger.customers,
			ledger.summary.revenue,
			incomeReady,
			incomeUnavailable,
		],
		["revenue-by-branch", ledger.branches, ledger.summary.revenue, incomeReady, incomeUnavailable],
	] as const)
		output.set(
			key,
			ready
				? availableDataset(
						key,
						summary.value,
						summary.count,
						rows,
						[{ key: "value", label: key === "expenses-by-account" ? "Expenses" : "Revenue" }],
						null
					)
				: unavailableDataset(key, issue)
		)
	for (const key of ["collections", "collections-trend"] as const) {
		output.set(
			key,
			collections.issues > 0
				? unavailableDataset(
						key,
						"A customer receipt contains an invalid amount. Review the source receipt before using this total."
					)
				: availableDataset(
						key,
						collections.value,
						collections.count,
						key === "collections"
							? [
									{
										key: "total",
										label: "Customer collections",
										values: { value: collections.value },
									},
								]
							: collections.trend,
						[
							{
								key: key === "collections" ? "value" : "collections",
								label: "Customer collections",
							},
						],
						key === "collections"
							? {
									previous: collections.previous,
									change: collections.change,
									percent: collections.percent,
								}
							: null
					)
		)
	}
	return COMPANY_BI_DATASETS.map(dataset => output.get(dataset.key)!)
}

@Injectable()
export class CompanyBiService {
	private readonly db = createDBClient()

	private async query<T>(runner: Runner, query: SQL): Promise<T[]> {
		const result = await runner.execute(query)
		return result.rows as T[]
	}

	private async actor(actorId: string) {
		const actor = await requireCompanyActor(actorId)
		// Also enforce this at the service boundary for non-HTTP callers.
		await assertActionPageAccess(actor, { routes: ["/accounting/bi-analytics"] }, {})
		return actor
	}

	private async definition(runner: Runner, actor: Actor): Promise<CompanyBiDefinitionResponse> {
		const [row] = await this.query<DefinitionRow>(
			runner,
			sql`
			SELECT definition, revision, updated_at FROM bi_company_dashboards WHERE company_id = ${actor.companyId}
		`
		)
		return row
			? {
					definition: safeDefinition(row.definition),
					revision: row.revision,
					updatedAt: iso(row.updated_at),
					canEdit: actor.isAdmin === true,
				}
			: {
					definition: createDefaultCompanyBiDefinition(),
					revision: 0,
					updatedAt: null,
					canEdit: actor.isAdmin === true,
				}
	}

	async getDefinition(actorId: string) {
		return this.definition(this.db, await this.actor(actorId))
	}

	async saveDefinition(input: SaveCompanyBiDefinition, actorId: string) {
		const actor = await this.actor(actorId)
		if (!actor.isAdmin)
			throw new ForbiddenException(
				"Only company administrators can customize the shared dashboard."
			)
		const parsed = SaveCompanyBiDefinitionSchema.safeParse(input)
		if (!parsed.success)
			throw new BadRequestException(
				parsed.error.issues[0]?.message ??
					"The dashboard layout contains invalid widgets or positions."
			)
		const { definition, expectedRevision } = parsed.data
		return this.db.transaction(async tx => {
			const accountIds = [
				...new Set(
					definition.widgets
						.filter(widget => widget.datasetKey.startsWith("account:"))
						.map(widget => Number(widget.datasetKey.slice(8)))
				),
			]
			if (accountIds.length) {
				const owned = await this.query<{ id: number }>(
					tx,
					sql`SELECT id FROM chart_of_accounts
					WHERE company_id = ${actor.companyId} AND id IN (${sql.join(
						accountIds.map(id => sql`${id}`),
						sql`, `
					)})`
				)
				if (owned.length !== accountIds.length)
					throw new BadRequestException("Choose accounts from this company's Chart of Accounts.")
			}
			const serialized = JSON.stringify(definition)
			const rows =
				expectedRevision === 0
					? await this.query<DefinitionRow>(
							tx,
							sql`
					INSERT INTO bi_company_dashboards (company_id, definition, revision, updated_by_id)
					VALUES (${actor.companyId}, ${serialized}::jsonb, 1, ${actor.id})
					ON CONFLICT (company_id) DO NOTHING RETURNING definition, revision, updated_at
				`
						)
					: await this.query<DefinitionRow>(
							tx,
							sql`
					UPDATE bi_company_dashboards SET definition = ${serialized}::jsonb, revision = revision + 1,
						updated_by_id = ${actor.id}, updated_at = now()
					WHERE company_id = ${actor.companyId} AND revision = ${expectedRevision}
					RETURNING definition, revision, updated_at
				`
						)
			const row = rows[0]
			if (!row)
				throw new ConflictException(
					"The company dashboard changed in another session. Reload the latest layout before continuing."
				)
			await this.audit(tx, actor, "update", "Company dashboard layout", actor.companyId, {
				revision: row.revision,
				widgetCount: definition.widgets.length,
			})
			return {
				definition: safeDefinition(row.definition),
				revision: row.revision,
				updatedAt: iso(row.updated_at),
				canEdit: true,
			}
		})
	}

	private async branches(runner: Runner, actor: Actor, filters: CompanyBiFilters) {
		const rows = await this.query<{ id: number; name: string }>(
			runner,
			sql`
			SELECT id, name FROM branches WHERE company_id = ${actor.companyId} ORDER BY name, id
		`
		)
		if (filters.branchId !== undefined && !rows.some(branch => branch.id === filters.branchId))
			throw new NotFoundException("The selected branch is not available in this company.")
		return rows
	}

	private async snapshot(
		runner: Runner,
		actor: Actor,
		filters: CompanyBiFilters,
		generatedAt: string
	): Promise<CompanyBiSnapshot> {
		const normalized = companyBiRange(filters).filters
		const branches = await this.branches(runner, actor, normalized)
		const [ledger] = await this.query<{ payload: LedgerAggregate }>(
			runner,
			companyBiLedgerAggregateSql(actor.companyId, normalized, generatedAt)
		)
		const [collections] = await this.query<{ payload: CollectionAggregate }>(
			runner,
			companyBiCollectionAggregateSql(actor.companyId, normalized)
		)
		if (!ledger || !collections)
			throw new BadRequestException("Accounting data could not be aggregated.")
		const accounts = await this.query<{ payload: CompanyBiDataset }>(
			runner,
			companyBiAccountAggregateSql(actor.companyId, normalized, generatedAt)
		)
		return {
			generatedAt,
			filters: normalized,
			branches,
			datasets: [
				...assembleCompanyBiDatasets(ledger.payload, collections.payload),
				...accounts.map(row => row.payload),
			],
		}
	}

	async getData(filters: CompanyBiFilters, actorId: string): Promise<CompanyBiSnapshot> {
		const actor = await this.actor(actorId)
		const generatedAt = new Date().toISOString()
		return this.db.transaction(tx => this.snapshot(tx, actor, filters, generatedAt), {
			isolationLevel: "repeatable read",
			accessMode: "read only",
		})
	}

	private async sourceHref(actor: Actor, collections: boolean) {
		const route = collections ? "/accounting/receipts" : "/accounting/general-journal"
		try {
			await assertActionPageAccess(actor, { routes: [route] }, {})
			return route
		} catch (error) {
			if (error instanceof ForbiddenException) return null
			throw error
		}
	}

	async getRecords(
		input: CompanyBiRecordsQuery,
		actorId: string
	): Promise<CompanyBiRecordsResponse> {
		const actor = await this.actor(actorId)
		const parsed = CompanyBiRecordsQuerySchema.safeParse(input)
		if (!parsed.success)
			throw new BadRequestException("Choose valid record filters and pagination.")
		const { datasetKey, bucketKey, seriesKey, page, pageSize, ...filters } = parsed.data
		const series = companyBiSeries(datasetKey, seriesKey)
		const collectionDataset = datasetKey === "collections" || datasetKey === "collections-trend"
		if (datasetKey === "collections" && bucketKey !== undefined && bucketKey !== "total")
			throw new BadRequestException("This dataset does not contain chart buckets.")
		const sourceHref = await this.sourceHref(actor, collectionDataset)
		const generatedAt = new Date().toISOString()
		return this.db.transaction(
			async tx => {
				const snapshot = await this.snapshot(tx, actor, filters, generatedAt)
				const dataset = snapshot.datasets.find(dataset => dataset.key === datasetKey)
				if (!dataset)
					throw new NotFoundException(
						"This account is not available in the company Chart of Accounts."
					)
				if (dataset.status === "unavailable") throw new BadRequestException(dataset.detail)
				if (
					bucketKey !== undefined &&
					bucketKey !== "total" &&
					!dataset.rows.some(row => row.key === bucketKey)
				)
					throw new BadRequestException(
						"The selected chart bucket is not available for these filters."
					)
				const [result] = await this.query<RawRecords>(
					tx,
					collectionDataset
						? companyBiCollectionRecordsSql(actor.companyId, filters, bucketKey, page, pageSize)
						: companyBiLedgerRecordsSql(
								actor.companyId,
								filters,
								generatedAt,
								datasetKey,
								bucketKey,
								series,
								page,
								pageSize
							)
				)
				if (!result) throw new BadRequestException("Unable to load the source records.")
				return {
					datasetKey,
					label: dataset.label,
					rows: result.rows.map(row => ({
						...row,
						sourceHref: sourceHref
							? `${sourceHref}?search=${encodeURIComponent(row.reference)}`
							: null,
					})),
					total: result.total,
					aggregateTotal: result.aggregate_total,
					page,
					pageSize,
				}
			},
			{ isolationLevel: "repeatable read", accessMode: "read only" }
		)
	}

	async exportDashboard(
		input: CompanyBiExportInput,
		actorId: string
	): Promise<CompanyBiExportResponse> {
		const actor = await this.actor(actorId)
		const parsed = CompanyBiExportInputSchema.safeParse(input)
		if (!parsed.success) throw new BadRequestException("Choose valid export filters and format.")
		const { revision, format, widgetId, ...filters } = parsed.data
		const generatedAt = new Date().toISOString()
		const auditEntityId = `company-bi-${actor.companyId}-${Date.now()}`
		return this.db.transaction(
			async tx => {
				const definition = await this.definition(tx, actor)
				if (definition.revision !== revision)
					throw new ConflictException("The dashboard layout changed. Reload before exporting.")
				const saved = definition.definition
				if (widgetId && !saved.widgets.some(widget => widget.id === widgetId))
					throw new NotFoundException("The selected widget is no longer in the saved dashboard.")
				const exported = widgetId
					? {
							widgets: saved.widgets.filter(widget => widget.id === widgetId),
							layouts: {
								lg: saved.layouts.lg.filter(item => item.i === widgetId),
								...(saved.layouts.md
									? { md: saved.layouts.md.filter(item => item.i === widgetId) }
									: {}),
								...(saved.layouts.sm
									? { sm: saved.layouts.sm.filter(item => item.i === widgetId) }
									: {}),
							},
						}
					: saved
				const snapshot = await this.snapshot(tx, actor, filters, generatedAt)
				await this.audit(tx, actor, "export", "Company dashboard export", auditEntityId, {
					format,
					revision,
					generatedAt,
					filters,
					widgetCount: exported.widgets.length,
					widgetId: widgetId ?? null,
					datasets: snapshot.datasets.map(({ key, status, total }) => ({ key, status, total })),
				})
				return {
					snapshot,
					definition: exported,
					widgetId,
					revision,
					generatedAt,
					auditEntityId,
					format,
				}
			},
			{ isolationLevel: "repeatable read" }
		)
	}

	private async audit(
		runner: Runner,
		actor: Actor,
		action: "update" | "export",
		entity: string,
		entityId: string,
		detail: Record<string, unknown>
	) {
		await runner.execute(sql`
			INSERT INTO audit_logs (company_id, user_id, user_name, action, module, entity_name, entity_id, activity, new_values)
			VALUES (${actor.companyId}, ${actor.id}, ${actor.name}, ${action}, 'bi-analytics', ${entity}, ${entityId},
				${action === "export" ? "Exported company BI dashboard" : "Updated shared company BI dashboard"}, ${JSON.stringify(detail)}::jsonb)
		`)
	}
}
