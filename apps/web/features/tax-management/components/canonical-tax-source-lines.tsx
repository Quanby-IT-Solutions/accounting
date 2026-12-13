"use client"

import { useId, useState } from "react"
import Link from "next/link"
import { Download01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import {
	taxReconciliationColumns,
	type TaxReconciliationLayout,
} from "@repo/contracts/src/report-layout"

import { AccountingPdfButton } from "@/core/components/accounting/accounting-pdf-button"
import { ReportLayoutDialog } from "@/core/components/accounting/report-layout-dialog"
import { Alert, AlertTitle } from "@/core/components/ui/alert"
import { Button, buttonVariants } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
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
import { cn } from "@/core/lib/utils"
import { ModulePagination } from "@/features/gam/components/module-primitives"
import {
	useAssignCanonicalTaxSourceMutation,
	useCanonicalTaxSourcesQuery,
	useExportTaxReconciliationMutation,
	useTaxTypesQuery,
	type CanonicalTaxSource,
	type CanonicalTaxSourceFilter,
} from "@/features/tax-management/api/use-tax-management"
import { TableSkeletonRows } from "@/app/(site)/(workspace)/accounting/components/table-skeleton-rows"

const php = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" })
const defaultColumns = [
	"source",
	"invoiceNo",
	"documentDate",
	"description",
	"journalReference",
	"lineTotal",
	"outputVat",
	"inputVat",
	"accountCode",
	"taxType",
	"reviewNotes",
] as const
const standardColumns = [
	"invoiceSource",
	"dateItem",
	"journalReference",
	"lineTotal",
	"outputVat",
	"inputVat",
	"accountCode",
	"taxType",
] as const
const columnLabels = {
	...taxReconciliationColumns,
	invoiceSource: "Source / Invoice",
	dateItem: "Date / Item",
	journalReference: "Posted journal",
}
const amountColumns = new Set<string>(["lineTotal", "outputVat", "inputVat"])
const columnWidths: Partial<Record<keyof typeof columnLabels, string>> = {
	accountCode: "min-w-28",
	dateItem: "min-w-40",
	description: "min-w-36",
	documentDate: "min-w-27",
	invoiceNo: "min-w-24",
	invoiceSource: "min-w-28",
	journalReference: "min-w-32",
	reviewNotes: "min-w-28",
	source: "min-w-17",
	taxType: "min-w-28",
}
const selectClassName =
	"border-input bg-background text-foreground focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none transition-[color,box-shadow] focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50"

export function CanonicalTaxSourceLines() {
	const fieldId = useId()
	const [period, setPeriod] = useState(() =>
		new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 7)
	)
	const [applicability, setApplicability] =
		useState<NonNullable<CanonicalTaxSourceFilter["applicability"]>>("All")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)
	const filters = { period, applicability }
	const query = useCanonicalTaxSourcesQuery(filters)
	const types = useTaxTypesQuery({})
	const mutation = useAssignCanonicalTaxSourceMutation()
	const exportMutation = useExportTaxReconciliationMutation()
	const [selected, setSelected] = useState<CanonicalTaxSource | null>(null)
	const [accountCode, setAccountCode] = useState("")
	const [taxTypeId, setTaxTypeId] = useState("")
	const [error, setError] = useState<string | null>(null)
	const [layout, setLayout] = useState<TaxReconciliationLayout>()
	const columns = layout?.columns ?? standardColumns
	const taxTypeById = new Map((types.data ?? []).map(t => [t.id, t]))
	const validPeriod = /^\d{4}-(0[1-9]|1[0-2])$/.test(period)
	const classificationUnavailable = types.isError || types.isLoading || mutation.isPending
	const lines = query.data?.lines ?? []
	const lastPage = Math.max(1, Math.ceil(lines.length / pageSize))
	const activePage = Math.min(page, lastPage)
	const visibleLines = lines.slice((activePage - 1) * pageSize, activePage * pageSize)
	async function exportSchedule() {
		try {
			const result = await exportMutation.mutateAsync({ ...filters, layout })
			downloadCsv(result.filename, result.csv)
			toast.success(`Exported ${result.rowCount} invoice lines.`)
		} catch (error) {
			toast.error(
				getApiErrorMessage(error, "The tax reconciliation schedule could not be exported.")
			)
		}
	}
	function edit(line: CanonicalTaxSource) {
		setSelected(line)
		setAccountCode(line.accountCode ?? "")
		setTaxTypeId(line.taxTypeId?.toString() ?? "")
		setError(null)
	}
	function lineCells(line: CanonicalTaxSource) {
		const source = line.source === "AP" ? "Purchase" : "Sales"
		const invoiceHref =
			`/accounting/${line.source === "AP" ? "accounts-payable" : "sales-invoice"}?search=${encodeURIComponent(line.invoiceNo)}` as const
		const taxType = line.taxTypeId === null ? undefined : taxTypeById.get(line.taxTypeId)
		const reviewNotes = [
			line.validationMessage,
			!line.accountCode || !taxType ? "Missing filing classification" : null,
			taxType && !taxType.isActive ? "Inactive filing tax type" : null,
		]
			.filter(Boolean)
			.join(". ")
		return {
			...line,
			invoiceSource: (
				<Link className="underline underline-offset-4" href={invoiceHref}>
					{source} · {line.invoiceNo}
				</Link>
			),
			invoiceNo: (
				<Link className="underline underline-offset-4" href={invoiceHref}>
					{line.invoiceNo}
				</Link>
			),
			dateItem: (
				<>
					<div>{line.documentDate}</div>
					<div className="text-muted-foreground">
						{line.lineNo}. {line.description}
					</div>
					{line.validationMessage ? (
						<p className="text-destructive mt-1 text-xs">{line.validationMessage}</p>
					) : null}
				</>
			),
			journalReference: (
				<AccountingPdfButton
					path={`/tax-management/source-lines/${line.source}/${line.lineId}/voucher.pdf?period=${encodeURIComponent(line.period)}`}
					filename={`journal-entry-voucher-${line.journalEntryId}.pdf`}
					variant="ghost"
				>
					<span className="sr-only">Download voucher </span>
					<span className="underline underline-offset-4">{line.journalReference}</span>
				</AccountingPdfButton>
			),
			taxType: line.taxTypeId
				? (taxType?.code ?? `Tax type #${line.taxTypeId}`)
				: "Needs classification",
			accountCode: line.accountCode ?? "Needs classification",
			lineTotal: php.format(Number(line.lineTotal)),
			outputVat: php.format(Number(line.outputVat)),
			inputVat: php.format(Number(line.inputVat)),
			reviewNotes,
		}
	}
	async function save() {
		if (!selected || !accountCode || !taxTypeId) {
			setError("Select a filing account and tax type.")
			return
		}
		try {
			await mutation.mutateAsync({
				source: selected.source,
				lineId: selected.lineId,
				accountCode,
				taxTypeId: Number(taxTypeId),
			})
			setSelected(null)
			toast.success("Filing classification saved.")
		} catch (e) {
			setError(e instanceof Error ? e.message : "Unable to save the filing classification.")
		}
	}
	return (
		<div className="bg-background min-w-0 space-y-4 rounded-lg border p-4">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div>
					<h2 className="text-sm font-semibold">{layout?.title ?? "Invoice tax reconciliation"}</h2>
					<p className="text-muted-foreground mt-1 text-sm">
						Reconcile invoice lines to their posted journals. Assign the filing account and tax type
						before computing.
					</p>
				</div>
				<Link
					className={buttonVariants({ variant: "outline", size: "sm" })}
					href="/accounting/bir-forms"
				>
					Open BIR forms
				</Link>
			</div>
			<div className="flex flex-wrap items-end justify-between gap-3">
				<div className="grid w-full gap-3 sm:max-w-md sm:grid-cols-2">
					<div className="min-w-0 space-y-1.5">
						<Label htmlFor={`${fieldId}-period`} className="text-muted-foreground text-xs">
							Period
						</Label>
						<Input
							id={`${fieldId}-period`}
							aria-label="Source period"
							className="h-9"
							type="month"
							value={period}
							onChange={event => {
								setPeriod(event.target.value)
								setPage(1)
							}}
						/>
					</div>
					<div className="min-w-0 space-y-1.5">
						<Label htmlFor={`${fieldId}-source`} className="text-muted-foreground text-xs">
							Source
						</Label>
						<select
							id={`${fieldId}-source`}
							value={applicability}
							onChange={event => {
								setApplicability(event.target.value as typeof applicability)
								setPage(1)
							}}
							className={selectClassName}
						>
							<option value="All">Sales and purchases</option>
							<option value="AR">Sales</option>
							<option value="AP">Purchases</option>
						</select>
					</div>
				</div>
				<div className="flex flex-wrap gap-2">
					<ReportLayoutDialog
						labels={taxReconciliationColumns}
						defaultColumns={defaultColumns}
						layout={layout}
						onApply={setLayout}
					/>
					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={() => void exportSchedule()}
						disabled={
							!validPeriod ||
							query.isFetching ||
							query.isError ||
							exportMutation.isPending ||
							lines.length === 0
						}
					>
						<HugeiconsIcon icon={Download01Icon} aria-hidden="true" />
						{exportMutation.isPending ? "Exporting…" : "Export reconciliation"}
					</Button>
				</div>
			</div>
			{types.isError ? (
				<Alert
					variant="destructive"
					className="flex flex-wrap items-center justify-between gap-2 p-3"
				>
					<AlertTitle>Filing tax types could not be loaded.</AlertTitle>
					<Button
						size="sm"
						variant="outline"
						onClick={() => void types.refetch()}
						disabled={types.isFetching}
					>
						Retry filing tax types
					</Button>
				</Alert>
			) : null}
			{!validPeriod ? (
				<p className="text-muted-foreground text-sm">
					Select a valid period to review invoice source lines.
				</p>
			) : query.isError ? (
				<Alert
					variant="destructive"
					className="flex flex-wrap items-center justify-between gap-2 p-3"
				>
					<AlertTitle>Invoice source lines could not be loaded.</AlertTitle>
					<Button
						size="sm"
						variant="outline"
						onClick={() => void query.refetch()}
						disabled={query.isFetching}
					>
						Retry source lines
					</Button>
				</Alert>
			) : (
				<>
					<Table
						appearance="source-document"
						sizing="natural"
						aria-label="Invoice tax source lines"
						aria-busy={query.isFetching}
					>
						<TableHeader>
							<TableRow>
								{columns.map(column => (
									<TableHead
										className={cn(
											"px-3 wrap-normal",
											columnWidths[column],
											amountColumns.has(column) && "min-w-24 text-right"
										)}
										key={column}
										scope="col"
									>
										{columnLabels[column]}
									</TableHead>
								))}
								<TableHead scope="col" className="px-3 text-right whitespace-nowrap">
									Actions
								</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{query.isLoading ? (
								<TableSkeletonRows columnCount={columns.length + 1} rowCount={5} />
							) : null}
							{visibleLines.map(line => {
								const cells = lineCells(line)
								return (
									<TableRow key={`${line.source}:${line.lineId}`}>
										{columns.map(column => (
											<TableCell
												className={cn(
													"px-3",
													amountColumns.has(column) && "text-right tabular-nums",
													(column === "accountCode" || column === "taxType") && "wrap-normal",
													(column === "documentDate" || column === "journalReference") &&
														"whitespace-nowrap"
												)}
												key={column}
											>
												{cells[column]}
											</TableCell>
										))}
										<TableCell className="px-3 text-right">
											<RowActionsMenu label={`Actions for ${line.invoiceNo} line ${line.lineNo}`}>
												<Button
													variant="ghost"
													size="sm"
													disabled={classificationUnavailable}
													onClick={() => edit(line)}
												>
													Classify line
												</Button>
											</RowActionsMenu>
										</TableCell>
									</TableRow>
								)
							})}
							{!query.isLoading && !lines.length ? (
								<TableRow>
									<TableCell
										className="text-muted-foreground px-3 py-6 text-center"
										colSpan={columns.length + 1}
									>
										No issued invoice lines for this period.
									</TableCell>
								</TableRow>
							) : null}
						</TableBody>
					</Table>
					{lines.length ? (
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
				</>
			)}
			<Dialog
				open={selected !== null}
				onOpenChange={open => {
					if (!open && !mutation.isPending) setSelected(null)
				}}
			>
				<DialogContent className="sm:max-w-lg">
					<DialogHeader>
						<DialogTitle>Filing classification</DialogTitle>
						<DialogDescription>
							{selected ? `Invoice ${selected.invoiceNo} · line ${selected.lineNo}` : ""}
						</DialogDescription>
					</DialogHeader>
					<div className="space-y-4">
						<div className="space-y-1.5">
							<Label htmlFor={`${fieldId}-account`}>Company account</Label>
							<select
								id={`${fieldId}-account`}
								aria-label="Filing account"
								className={selectClassName}
								value={accountCode}
								onChange={e => setAccountCode(e.target.value)}
							>
								<option value="">Select account</option>
								{(query.data?.accounts ?? []).map(a => (
									<option key={a.accountCode} value={a.accountCode}>
										{a.accountCode} · {a.accountName}
									</option>
								))}
							</select>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor={`${fieldId}-tax-type`}>Filing tax type</Label>
							<select
								id={`${fieldId}-tax-type`}
								className={selectClassName}
								value={taxTypeId}
								onChange={e => setTaxTypeId(e.target.value)}
							>
								<option value="">Select tax type</option>
								{(types.data ?? [])
									.filter(
										t =>
											t.isActive &&
											(t.applicability === selected?.source || t.applicability === "All")
									)
									.map(t => (
										<option key={t.id} value={t.id}>
											{t.code} · {t.name}
										</option>
									))}
							</select>
						</div>
						<p className="text-muted-foreground text-sm">
							The filing calculation uses the selected account and tax type.
						</p>
						{error ? (
							<p role="alert" className="text-destructive text-sm">
								{error}
							</p>
						) : null}
					</div>
					<DialogFooter>
						<Button
							variant="outline"
							onClick={() => setSelected(null)}
							disabled={mutation.isPending}
						>
							Cancel
						</Button>
						<Button onClick={() => void save()} disabled={classificationUnavailable}>
							{mutation.isPending ? "Saving…" : "Save classification"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	)
}
