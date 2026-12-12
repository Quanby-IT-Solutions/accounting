"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { toast } from "sonner"

import { ledgerReportColumns, type LedgerReportLayout } from "@repo/contracts/src/report-layout"

import { ReportLayoutDialog } from "@/core/components/accounting/report-layout-dialog"
import { Button } from "@/core/components/ui/button"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { downloadCsv } from "@/core/lib/download-csv"
import {
	useExportGlLedgerMutation,
	useGlAccountLedgerQuery,
	type GlAccountLedgerInput,
	type GlLedgerLine,
} from "@/features/general-ledger/api/use-general-ledger"

const dimensions = [
	{ label: "Branch", all: "All branches", id: "branchId", name: "branchName" },
	{ label: "Customer", all: "All customers", id: "customerId", name: "customerName" },
	{ label: "Supplier", all: "All suppliers", id: "supplierId", name: "supplierName" },
] as const
type DimensionId = (typeof dimensions)[number]["id"]
type Filters = Pick<GlAccountLedgerInput, DimensionId>
const pageSize = 25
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
			<Link
				className="underline underline-offset-4"
				href={`/accounting/general-journal?search=${encodeURIComponent(line.referenceNo)}`}
			>
				{line.referenceNo}
			</Link>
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
}: {
	accountCode?: string
	year: number
	month: number | null
	sourceLines: readonly GlLedgerLine[]
	loadingOptions: boolean
	optionsUnavailable: boolean
}) {
	const [filters, setFilters] = useState<Filters>({})
	const [page, setPage] = useState(1)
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

	return (
		<details className="space-y-4 rounded-lg border p-4 print:hidden">
			<summary className="cursor-pointer text-sm font-semibold">Subsidiary ledger</summary>
			<div className="flex flex-wrap items-end gap-3">
				{options.map(option => (
					<label key={option.id} className="text-muted-foreground min-w-36 space-y-1 text-sm">
						<span>{option.label}</span>
						<select
							className="text-foreground bg-background block h-9 w-full rounded-lg border px-2"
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
					</label>
				))}
				<ReportLayoutDialog
					labels={ledgerReportColumns}
					defaultColumns={defaultColumns}
					layout={layout}
					onApply={setLayout}
				/>
				<Button
					type="button"
					variant="outline"
					onClick={() => void exportCsv()}
					disabled={
						!selected ||
						query.isFetching ||
						query.isError ||
						!lines.length ||
						exportLedger.isPending
					}
				>
					{exportLedger.isPending ? "Exporting…" : "Export subsidiary ledger"}
				</Button>
			</div>
			{loadingOptions ? (
				<p className="text-muted-foreground text-sm" role="status">
					Loading dimensions…
				</p>
			) : null}
			{optionsUnavailable ? (
				<p className="text-destructive text-sm" role="alert">
					Ledger dimensions could not be loaded. Retry the general ledger above.
				</p>
			) : null}
			{!selected && !loadingOptions && !optionsUnavailable ? (
				<p className="text-muted-foreground text-sm">
					Select a branch, customer or supplier to view posted activity.
				</p>
			) : null}
			{query.isLoading ? (
				<p className="text-muted-foreground text-sm" role="status">
					Loading subsidiary ledger…
				</p>
			) : null}
			{query.isError ? (
				<div className="text-destructive flex flex-wrap items-center gap-3 text-sm" role="alert">
					<p>Subsidiary ledger could not be loaded.</p>
					<Button type="button" variant="outline" onClick={() => void query.refetch()}>
						Retry subsidiary ledger
					</Button>
				</div>
			) : null}
			{ledger && !query.isError ? (
				<>
					{layout?.title ? <h3 className="font-semibold">{layout.title}</h3> : null}
					<div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
						<p>
							Total debit <strong>{php.format(Number(ledger.totalDebit))}</strong>
						</p>
						<p>
							Total credit <strong>{php.format(Number(ledger.totalCredit))}</strong>
						</p>
						{accountCode ? (
							<p>
								Ending balance <strong>{php.format(Number(ledger.endingBalance))}</strong>
							</p>
						) : null}
					</div>
					{lines.length ? (
						<>
							<RecordTableViewport label="Subsidiary ledger">
								<table className="w-full min-w-[720px] text-left text-sm">
									<thead className="bg-muted/60">
										<tr>
											{columns.map(column => (
												<th key={column} scope="col" className="p-2">
													{ledgerReportColumns[column]}
												</th>
											))}
										</tr>
									</thead>
									<tbody>
										{lines.slice((activePage - 1) * pageSize, activePage * pageSize).map(line => {
											const cells = ledgerCells(line, !layout)
											return (
												<tr className="border-b" key={line.lineId}>
													{columns.map(column => (
														<td className="p-2" key={column}>
															{cells[column] ?? "—"}
														</td>
													))}
												</tr>
											)
										})}
									</tbody>
								</table>
							</RecordTableViewport>
							{lastPage > 1 ? (
								<div
									className="flex items-center justify-end gap-3 text-sm"
									aria-label="Subsidiary ledger pages"
								>
									<Button
										type="button"
										variant="outline"
										size="sm"
										disabled={activePage === 1}
										onClick={() => setPage(activePage - 1)}
									>
										Previous
									</Button>
									<span>
										Page {activePage} of {lastPage}
									</span>
									<Button
										type="button"
										variant="outline"
										size="sm"
										disabled={activePage === lastPage}
										onClick={() => setPage(activePage + 1)}
									>
										Next
									</Button>
								</div>
							) : null}
						</>
					) : (
						<p className="text-muted-foreground text-sm">
							No posted entries match these dimensions and the selected period.
						</p>
					)}
				</>
			) : null}
		</details>
	)
}
