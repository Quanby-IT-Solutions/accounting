"use client"

import { useState } from "react"
import Link from "next/link"
import { toast } from "sonner"

import {
	taxReconciliationColumns,
	type TaxReconciliationLayout,
} from "@repo/contracts/src/report-layout"

import { ReportLayoutDialog } from "@/core/components/accounting/report-layout-dialog"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { downloadCsv } from "@/core/lib/download-csv"
import {
	useAssignCanonicalTaxSourceMutation,
	useCanonicalTaxSourcesQuery,
	useExportTaxReconciliationMutation,
	useTaxTypesQuery,
	type CanonicalTaxSource,
	type CanonicalTaxSourceFilter,
} from "@/features/tax-management/api/use-tax-management"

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

export function CanonicalTaxSourceLines() {
	const [period, setPeriod] = useState(() =>
		new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 7)
	)
	const [applicability, setApplicability] =
		useState<NonNullable<CanonicalTaxSourceFilter["applicability"]>>("All")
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
				<Link
					className="underline underline-offset-4"
					href={`/accounting/general-journal?search=${encodeURIComponent(line.journalReference)}`}
				>
					{line.journalReference}
				</Link>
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
		<div className="bg-background space-y-4 rounded-lg border p-4">
			<div className="flex flex-wrap items-end justify-between gap-3">
				<div>
					<h2 className="font-medium">{layout?.title ?? "Invoice tax reconciliation"}</h2>
					<p className="text-muted-foreground text-sm">
						Reconcile invoice lines to their posted journals. Assign the filing account and tax type
						before computing.
					</p>
					<Link className="text-sm underline underline-offset-4" href="/accounting/bir-forms">
						Open BIR forms
					</Link>
				</div>
				<label className="space-y-1 text-sm">
					Period
					<Input
						aria-label="Source period"
						type="month"
						value={period}
						onChange={e => setPeriod(e.target.value)}
					/>
				</label>
				<label className="space-y-1 text-sm">
					Source
					<select
						value={applicability}
						onChange={event => setApplicability(event.target.value as typeof applicability)}
						className="bg-background block h-8 rounded-lg border px-2"
					>
						<option value="All">Sales and purchases</option>
						<option value="AR">Sales</option>
						<option value="AP">Purchases</option>
					</select>
				</label>
				<ReportLayoutDialog
					labels={taxReconciliationColumns}
					defaultColumns={defaultColumns}
					layout={layout}
					onApply={setLayout}
				/>
				<Button
					type="button"
					variant="outline"
					onClick={() => void exportSchedule()}
					disabled={
						!validPeriod ||
						query.isLoading ||
						query.isError ||
						exportMutation.isPending ||
						lines.length === 0
					}
				>
					{exportMutation.isPending ? "Exporting…" : "Export reconciliation"}
				</Button>
			</div>
			{types.isError ? (
				<div
					role="alert"
					className="text-destructive flex flex-wrap items-center justify-between gap-3 text-sm"
				>
					<p>
						Filing tax types could not be loaded. Classification is unavailable until they load.
					</p>
					<Button variant="outline" onClick={() => void types.refetch()}>
						Retry filing tax types
					</Button>
				</div>
			) : null}
			{!validPeriod ? (
				<p className="text-muted-foreground text-sm">
					Select a valid period to review invoice source lines.
				</p>
			) : query.isError ? (
				<div role="alert" className="text-destructive text-sm">
					Invoice source lines could not be loaded.{" "}
					<Button variant="outline" onClick={() => void query.refetch()}>
						Retry source lines
					</Button>
				</div>
			) : query.isLoading ? (
				<p role="status">Loading invoice source lines…</p>
			) : (
				<RecordTableViewport>
					<table className="w-full min-w-[1120px] text-sm">
						<thead>
							<tr className="border-b text-left">
								{columns.map(column => (
									<th
										className={amountColumns.has(column) ? "p-3 text-right" : "p-3"}
										key={column}
										scope="col"
									>
										{columnLabels[column]}
									</th>
								))}
								<th className="p-3">Actions</th>
							</tr>
						</thead>
						<tbody>
							{lines.map(line => {
								const cells = lineCells(line)
								return (
									<tr key={`${line.source}:${line.lineId}`} className="border-b">
										{columns.map(column => (
											<td
												className={amountColumns.has(column) ? "p-3 text-right" : "p-3"}
												key={column}
											>
												{cells[column]}
											</td>
										))}
										<td className="p-3">
											<RowActionsMenu label={`Actions for ${line.invoiceNo} line ${line.lineNo}`}>
												<Button
													variant="outline"
													size="sm"
													disabled={classificationUnavailable}
													onClick={() => edit(line)}
												>
													Classify line
												</Button>
											</RowActionsMenu>
										</td>
									</tr>
								)
							})}
							{!lines.length ? (
								<tr>
									<td
										className="text-muted-foreground p-8 text-center"
										colSpan={columns.length + 1}
									>
										No issued invoice lines for this period.
									</td>
								</tr>
							) : null}
						</tbody>
					</table>
				</RecordTableViewport>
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
						<label className="block space-y-1 text-sm">
							Company account
							<select
								aria-label="Filing account"
								className="bg-background h-10 w-full rounded-md border px-3"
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
						</label>
						<label className="block space-y-1 text-sm">
							Filing tax type
							<select
								aria-label="Filing tax type"
								className="bg-background h-10 w-full rounded-md border px-3"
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
						</label>
						<p className="text-muted-foreground text-sm">
							This classification is used for filing. Invoice amounts, VAT treatment, payments and
							journal entries stay unchanged.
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
