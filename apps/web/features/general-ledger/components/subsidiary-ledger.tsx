"use client"

import { useId, useMemo, useState } from "react"
import { Download01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { ledgerReportColumns, type LedgerReportLayout } from "@repo/contracts/src/report-layout"

import { AccountingPdfButton } from "@/core/components/accounting/accounting-pdf-button"
import { ReportLayoutDialog } from "@/core/components/accounting/report-layout-dialog"
import { Alert, AlertTitle } from "@/core/components/ui/alert"
import { Button } from "@/core/components/ui/button"
import { Label } from "@/core/components/ui/label"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { downloadCsv } from "@/core/lib/download-csv"
import { FinanceSummaryStrip } from "@/features/accounting-fmis/components/finance-summary-strip"
import { ModulePagination } from "@/features/gam/components/module-primitives"
import {
	useExportGlLedgerMutation,
	useGlAccountLedgerQuery,
	type GlAccountLedgerInput,
	type GlLedgerLine,
} from "@/features/general-ledger/api/use-general-ledger"
import { TableSkeletonRows } from "@/app/(site)/(workspace)/accounting/components/table-skeleton-rows"

const dimensions = [
	{ label: "Branch", all: "All branches", id: "branchId", name: "branchName" },
	{ label: "Customer", all: "All customers", id: "customerId", name: "customerName" },
	{ label: "Supplier", all: "All suppliers", id: "supplierId", name: "supplierName" },
] as const
type DimensionId = (typeof dimensions)[number]["id"]
type Filters = Pick<GlAccountLedgerInput, DimensionId>
const php = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" })
const defaultColumns = [
	"entryDate",
	"referenceNo",
	"accountCode",
	"description",
	"debit",
	"credit",
] as const

function ledgerCells(line: GlLedgerLine, standardLayout: boolean) {
	return {
		referenceNo: (
			<AccountingPdfButton
				path={`/general-ledger/journal-entries/${line.entryId}/voucher.pdf`}
				filename={`journal-entry-voucher-${line.entryId}.pdf`}
				variant="ghost"
			>
				<span className="sr-only">Download voucher </span>
				<span className="underline underline-offset-4">{line.referenceNo}</span>
			</AccountingPdfButton>
		),
		entryDate: line.entryDate,
		period: line.period,
		accountCode: standardLayout ? `${line.accountCode} · ${line.accountTitle}` : line.accountCode,
		accountTitle: line.accountTitle,
		description: line.description,
		debit: php.format(Number(line.debit)),
		credit: php.format(Number(line.credit)),
		sourceModule: line.source.sourceModule,
		sourceDocument: [line.source.sourceDocumentType, line.source.sourceDocumentId]
			.filter(Boolean)
			.join(" #"),
		branch: line.source.branchName,
		terminal: line.source.terminalCode,
		customer: line.source.customerName,
		supplier: line.source.supplierName,
	}
}

export function SubsidiaryLedger({
	accountCode,
	year,
	month,
	sourceLines,
	loadingOptions,
	optionsUnavailable,
	initiallyExpanded = false,
	embedded = false,
}: {
	accountCode?: string
	year: number
	month: number | null
	sourceLines: readonly GlLedgerLine[]
	loadingOptions: boolean
	optionsUnavailable: boolean
	initiallyExpanded?: boolean
	embedded?: boolean
}) {
	const filterId = useId()
	const [filters, setFilters] = useState<Filters>({})
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)
	const [layout, setLayout] = useState<LedgerReportLayout>()
	const columns = layout?.columns ?? defaultColumns
	const selected = Object.values(filters).some(id => id !== undefined)
	const yearMonth = `${year}-${month ? String(month).padStart(2, "0") : ""}`
	const input = {
		...filters,
		accountCode,
		dateFrom: month ? `${yearMonth}-01` : `${year}-01-01`,
		dateTo: month
			? `${yearMonth}-${new Date(Date.UTC(year, month, 0)).getUTCDate()}`
			: `${year}-12-31`,
	}
	const query = useGlAccountLedgerQuery(selected ? input : null)
	const exportLedger = useExportGlLedgerMutation()
	const ledger = query.data
	const lines = ledger?.lines ?? []
	const lastPage = Math.max(1, Math.ceil(lines.length / pageSize))
	const activePage = Math.min(lastPage, page)
	const options = useMemo(
		() =>
			dimensions.map(dimension => {
				const values = new Map<number, string>()
				for (const { source } of sourceLines) {
					const id = source[dimension.id]
					if (id !== null) values.set(id, source[dimension.name] ?? `${dimension.label} #${id}`)
				}
				return {
					...dimension,
					values: [...values.entries()].sort((a, b) => a[1].localeCompare(b[1])),
				}
			}),
		[sourceLines]
	)

	function select(id: DimensionId, value: string) {
		setPage(1)
		setFilters(previous => ({ ...previous, [id]: value ? Number(value) : undefined }))
	}

	async function exportCsv() {
		try {
			const result = await exportLedger.mutateAsync({ ...input, layout })
			downloadCsv(`subsidiary-ledger-${month ? yearMonth : year}.csv`, result.content)
			toast.success(`Exported ${result.rowCount} subsidiary ledger lines.`)
		} catch (error) {
			toast.error(getApiErrorMessage(error, "The subsidiary ledger could not be exported."))
		}
	}

	const content = (
		<div className="min-w-0 space-y-4">
			<div className="space-y-3">
				<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
					{options.map(option => (
						<div key={option.id} className="min-w-0 space-y-1.5">
							<Label htmlFor={`${filterId}-${option.id}`} className="text-muted-foreground text-xs">
								{option.label}
							</Label>
							<select
								id={`${filterId}-${option.id}`}
								className="border-input bg-background text-foreground focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs transition-[color,box-shadow] outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50"
								value={filters[option.id] ?? ""}
								onChange={event => select(option.id, event.target.value)}
								disabled={loadingOptions || optionsUnavailable}
							>
								<option value="">{option.all}</option>
								{option.values.map(([id, name]) => (
									<option value={id} key={id}>
										{name}
									</option>
								))}
							</select>
						</div>
					))}
				</div>
				<div className="flex flex-wrap justify-end gap-2">
					<ReportLayoutDialog
						labels={ledgerReportColumns}
						defaultColumns={defaultColumns}
						layout={layout}
						onApply={setLayout}
					/>
					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={() => void exportCsv()}
						disabled={
							!selected ||
							query.isFetching ||
							query.isError ||
							!lines.length ||
							exportLedger.isPending
						}
					>
						<HugeiconsIcon icon={Download01Icon} aria-hidden="true" />
						{exportLedger.isPending ? "Exporting…" : "Export subsidiary ledger"}
					</Button>
				</div>
			</div>
			{loadingOptions ? (
				<p className="text-muted-foreground text-sm" role="status">
					Loading dimensions…
				</p>
			) : null}
			{optionsUnavailable ? (
				<Alert variant="destructive">
					<AlertTitle>Ledger dimensions could not be loaded.</AlertTitle>
				</Alert>
			) : null}
			{!selected && !loadingOptions && !optionsUnavailable ? (
				<p className="text-muted-foreground text-sm">
					Select a branch, customer or supplier to view posted activity.
				</p>
			) : null}
			{query.isError ? (
				<Alert
					variant="destructive"
					className="flex flex-wrap items-center justify-between gap-2 p-3"
				>
					<AlertTitle>Subsidiary ledger could not be loaded.</AlertTitle>
					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={() => void query.refetch()}
						disabled={query.isFetching}
					>
						Retry subsidiary ledger
					</Button>
				</Alert>
			) : null}
			{ledger && !query.isError ? (
				<>
					{layout?.title ? <h3 className="font-semibold">{layout.title}</h3> : null}
					<FinanceSummaryStrip
						variant="strip"
						items={[
							{ label: "Total debit", value: php.format(Number(ledger.totalDebit)) },
							{ label: "Total credit", value: php.format(Number(ledger.totalCredit)) },
							...(accountCode
								? [{ label: "Ending balance", value: php.format(Number(ledger.endingBalance)) }]
								: []),
						]}
					/>
				</>
			) : null}
			{selected && !query.isError ? (
				<Table
					appearance="source-document"
					sizing="natural"
					className={columns.length > 3 ? "min-w-[680px]" : "min-w-[340px]"}
					aria-label="Subsidiary ledger"
					aria-busy={query.isFetching}
				>
					<TableHeader>
						<TableRow>
							{columns.map(column => (
								<TableHead
									key={column}
									scope="col"
									className={column === "debit" || column === "credit" ? "px-3 text-right" : "px-3"}
								>
									{ledgerReportColumns[column]}
								</TableHead>
							))}
						</TableRow>
					</TableHeader>
					<TableBody>
						{query.isLoading ? (
							<TableSkeletonRows columnCount={columns.length} rowCount={5} />
						) : null}
						{lines.slice((activePage - 1) * pageSize, activePage * pageSize).map(line => {
							const cells = ledgerCells(line, !layout)
							return (
								<TableRow key={line.lineId}>
									{columns.map(column => (
										<TableCell
											className={
												column === "debit" || column === "credit"
													? "px-3 text-right tabular-nums"
													: "px-3"
											}
											key={column}
										>
											{cells[column] ?? "—"}
										</TableCell>
									))}
								</TableRow>
							)
						})}
						{ledger && !lines.length ? (
							<TableRow>
								<TableCell
									colSpan={columns.length}
									className="text-muted-foreground px-3 py-6 text-center"
								>
									No posted entries match these dimensions and the selected period.
								</TableCell>
							</TableRow>
						) : null}
					</TableBody>
				</Table>
			) : null}
			{ledger && !query.isError && lines.length > 0 ? (
				<ModulePagination
					page={activePage}
					totalPages={lastPage}
					totalItems={lines.length}
					pageSize={pageSize}
					onPageChange={setPage}
					onPageSizeChange={size => {
						setPageSize(size)
						setPage(1)
					}}
				/>
			) : null}
		</div>
	)

	if (embedded) return <section className="bg-background rounded-lg border p-4">{content}</section>
	return (
		<details
			open={initiallyExpanded || undefined}
			className="bg-background space-y-4 rounded-lg border p-4 print:hidden"
		>
			<summary className="cursor-pointer text-sm font-semibold">Subsidiary ledger</summary>
			{content}
		</details>
	)
}
