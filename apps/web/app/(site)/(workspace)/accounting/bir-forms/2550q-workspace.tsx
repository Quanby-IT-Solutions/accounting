"use client"

import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Card, CardContent } from "@/core/components/ui/card"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import { getBirFormCatalogEntry } from "@/features/accounting-fmis/bir-form-catalog"
import { use2550QPreviewQuery } from "@/features/bir-compliance/api/use-bir-compliance"
import { useBirFormWorkspace } from "@/features/bir-compliance/api/use-bir-form-workspace"
import { useValidatedBirSource } from "@/features/bir-compliance/api/use-validated-bir-source"
import { hasInvalidDraftFields } from "@/features/bir-compliance/lib/form-draft"

import { TableSkeletonRows } from "../components/table-skeleton-rows"
import { Bir2550QFormModal } from "./2550q-form-modal"
import {
	calculateBir2550Q,
	createSystemGeneratedBir2550QForm,
	formatMoney,
	quarterLabel,
	validateBir2550QForm,
	type Bir2550QFormData,
} from "./2550q-model"
import { BIR_2550Q_TEMPLATE_URL, buildFilledBir2550Q, pdf2550QBlobFromBytes } from "./2550q-pdf"

type VatReturnStatus = "draft" | "generated" | "reviewed" | "finalized" | "submitted" | "voided"

type VatReturnRecord = {
	id: number
	branchId: number | null
	formNo: string
	data: Bir2550QFormData
	status: VatReturnStatus
	reportRunId: number | null
}

type ReturnPeriod = {
	key: string
	year: number
	quarter: 1 | 2 | 3 | 4
	periodFrom: string
	periodTo: string
	label: string
}

const FORM_STATUS_LABELS: Record<VatReturnStatus, string> = {
	draft: "Draft",
	generated: "Generated",
	reviewed: "Reviewed",
	finalized: "Finalized",
	submitted: "Filed",
	voided: "Voided",
}

function currentManilaYearAndMonth() {
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: "Asia/Manila",
		year: "numeric",
		month: "numeric",
	}).formatToParts(new Date())
	return {
		year: Number(parts.find(part => part.type === "year")?.value),
		month: Number(parts.find(part => part.type === "month")?.value),
	}
}

function buildReturnPeriod(year: number, quarter: 1 | 2 | 3 | 4): ReturnPeriod {
	const startMonth = (quarter - 1) * 3 + 1
	const endMonth = startMonth + 2
	const monthName = new Intl.DateTimeFormat("en-PH", { month: "short", timeZone: "Asia/Manila" })
	const start = new Date(Date.UTC(year, startMonth - 1, 1))
	const end = new Date(Date.UTC(year, endMonth, 0))
	return {
		key: `${year}-Q${quarter}`,
		year,
		quarter,
		periodFrom: `${year}-${String(startMonth).padStart(2, "0")}-01`,
		periodTo: `${year}-${String(endMonth).padStart(2, "0")}-${String(end.getUTCDate()).padStart(2, "0")}`,
		label: `${year} · Q${quarter} (${monthName.format(start)} 1–${monthName.format(end)} ${end.getUTCDate()})`,
	}
}

function getReturnPeriods() {
	const { year, month } = currentManilaYearAndMonth()
	let cursorYear = year
	let cursorQuarter = Math.floor((month - 1) / 3) + 1
	const periods: ReturnPeriod[] = []
	for (let index = 0; index < 8; index += 1) {
		periods.push(buildReturnPeriod(cursorYear, cursorQuarter as 1 | 2 | 3 | 4))
		cursorQuarter -= 1
		if (cursorQuarter === 0) {
			cursorQuarter = 4
			cursorYear -= 1
		}
	}
	return periods
}

function defaultReturnPeriodKey(periods: ReturnPeriod[]) {
	const { year, month } = currentManilaYearAndMonth()
	const currentQuarter = Math.floor((month - 1) / 3) + 1
	const completedQuarter = currentQuarter === 1 ? 4 : currentQuarter - 1
	const completedYear = currentQuarter === 1 ? year - 1 : year
	return (
		periods.find(period => period.year === completedYear && period.quarter === completedQuarter)
			?.key ?? periods[0]!.key
	)
}

function asBir2550QFormData(value: Record<string, unknown>) {
	const blank = createSystemGeneratedBir2550QForm()
	return {
		...blank,
		...value,
		individualSignatory: {
			...blank.individualSignatory,
			...(value.individualSignatory as
				Partial<Bir2550QFormData["individualSignatory"]> | undefined),
		},
		nonIndividualSignatory: {
			...blank.nonIndividualSignatory,
			...(value.nonIndividualSignatory as
				Partial<Bir2550QFormData["nonIndividualSignatory"]> | undefined),
		},
	} as Bir2550QFormData
}

export function Bir2550QWorkspace() {
	const meta = getBirFormCatalogEntry("2550q")
	const { persistDraft, prefillMutation, persistedRecords, recordsQuery, isSaving } =
		useBirFormWorkspace("2550Q", true)
	const returnPeriods = getReturnPeriods()
	const [returnPeriodKey, setReturnPeriodKey] = useState(() =>
		defaultReturnPeriodKey(returnPeriods)
	)
	const selectedPeriod =
		returnPeriods.find(period => period.key === returnPeriodKey) ?? returnPeriods[0]!
	const vatPreviewQuery = use2550QPreviewQuery({
		periodStart: selectedPeriod.periodFrom,
		periodEnd: selectedPeriod.periodTo,
	})
	const [form, setForm] = useState(() => createSystemGeneratedBir2550QForm())
	const [search, setSearch] = useState("")
	const [status, setStatus] = useState<"all" | VatReturnStatus>("all")
	const [open, setOpen] = useState(false)
	const [editingId, setEditingId] = useState<number | null>(null)
	const [preparedReportId, setPreparedReportId] = useState<number | null>(null)
	const [autoGenerating, setAutoGenerating] = useState(false)
	const [generating, setGenerating] = useState(false)
	const [template, setTemplate] = useState<ArrayBuffer | null>(null)
	const [preview, setPreview] = useState("")
	const [previewError, setPreviewError] = useState<string | null>(null)
	const preparationRequest = useRef(0)
	const sourceGuard = useValidatedBirSource(
		open
			? (preparedReportId ??
					persistedRecords.find(record => record.id === editingId)?.reportRunId ??
					null)
			: null,
		"2550Q"
	)

	useEffect(() => {
		let active = true
		void fetch(BIR_2550Q_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) throw new Error("The BIR Form 2550Q template could not be loaded.")
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate(bytes)
			})
			.catch(error => {
				if (active)
					setPreviewError(error instanceof Error ? error.message : "Template load failed.")
			})
		return () => {
			active = false
		}
	}, [])

	useEffect(() => {
		if (!open || !template) return
		if (!sourceGuard.ready) {
			setPreview(BIR_2550Q_TEMPLATE_URL)
			return
		}
		let active = true
		let objectUrl: string | undefined
		setPreview("")
		const timer = window.setTimeout(() => {
			void buildFilledBir2550Q(form, template)
				.then(bytes => {
					if (active) {
						objectUrl = URL.createObjectURL(pdf2550QBlobFromBytes(bytes))
						setPreview(objectUrl)
						setPreviewError(null)
					}
				})
				.catch(error => {
					if (active) setPreviewError(error instanceof Error ? error.message : "Preview failed.")
				})
		}, 180)
		return () => {
			active = false
			window.clearTimeout(timer)
			if (objectUrl) URL.revokeObjectURL(objectUrl)
		}
	}, [form, open, template, sourceGuard.ready])

	const records: VatReturnRecord[] = persistedRecords.map(record => ({
		id: record.id,
		branchId: record.branchId,
		formNo: record.formNumber,
		data: asBir2550QFormData(record.formData),
		status: record.status as VatReturnStatus,
		reportRunId: record.reportRunId,
	}))
	const currentRecord = editingId ? records.find(record => record.id === editingId) : undefined

	function editForm(record: VatReturnRecord) {
		preparationRequest.current += 1
		setForm(structuredClone(record.data))
		setEditingId(record.id)
		setPreparedReportId(record.reportRunId)
		setPreview("")
		setOpen(true)
	}

	async function generateFromPostedBooks() {
		const request = ++preparationRequest.current
		setAutoGenerating(true)
		try {
			const existing = records.find(
				record =>
					record.branchId === null &&
					record.data.periodFrom === selectedPeriod.periodFrom &&
					record.data.periodTo === selectedPeriod.periodTo
			)
			if (existing && !["draft", "generated"].includes(existing.status)) {
				editForm(existing)
				return
			}
			if (!vatPreviewQuery.data || vatPreviewQuery.data.sourceCount === 0) {
				toast.error(
					"There are no posted Sales Book, Cash Receipts, Purchases Book, or Cash Disbursements records in this return period."
				)
				return
			}

			const prefill = await prefillMutation.mutateAsync({
				formType: "2550Q",
				periodStart: selectedPeriod.periodFrom,
				periodEnd: selectedPeriod.periodTo,
			})
			if (request !== preparationRequest.current) return
			if (!prefill.supported || !prefill.reportRun) {
				throw new Error(prefill.reason ?? "Unable to prepare the VAT return from posted books.")
			}
			const data = asBir2550QFormData({ ...existing?.data, ...prefill.formData })
			if (hasInvalidDraftFields(data, validateBir2550QForm(data))) {
				setForm(data)
				setEditingId(existing?.id ?? null)
				setPreparedReportId(prefill.reportRun.id)
				setPreview("")
				setOpen(true)
				toast.warning(
					"Review the highlighted automatically filled details before saving this draft.",
					{ position: "top-center" }
				)
				return
			}
			const saved = await persistDraft({
				id: existing?.id,
				reportRunId: prefill.reportRun.id,
				formNumber:
					existing?.formNo ??
					`BIR-2550Q-${selectedPeriod.year}-Q${selectedPeriod.quarter}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
				filingYear: selectedPeriod.year,
				periodStart: selectedPeriod.periodFrom,
				periodEnd: selectedPeriod.periodTo,
				formData: data as unknown as Record<string, unknown>,
				templatePath: BIR_2550Q_TEMPLATE_URL,
				status: "generated",
			})
			if (!saved) return
			if (request !== preparationRequest.current) return
			setForm(data)
			setEditingId(saved.id)
			setPreparedReportId(prefill.reportRun.id)
			toast.success(
				`Generated 2550Q draft from ${prefill.reportRun.summary.sourceCount ?? vatPreviewQuery.data?.sourceCount ?? 0} posted source records.`
			)
		} catch (error) {
			if (request !== preparationRequest.current) return
			toast.error(error instanceof Error ? error.message : "Unable to generate the 2550Q draft.")
		} finally {
			setAutoGenerating(false)
		}
	}

	async function save() {
		if (isSaving) return
		if (hasInvalidDraftFields(form, validateBir2550QForm(form))) {
			toast.error("Correct the highlighted 2550Q fields before saving.", { position: "top-center" })
			return
		}
		if (editingId && !currentRecord) {
			toast.error("The saved form could not be found. Reload the records before editing.")
			return
		}
		if (currentRecord && !["draft", "generated"].includes(currentRecord.status)) {
			toast.error("Only draft or generated 2550Q returns can be changed in this workspace.")
			return
		}
		const data = structuredClone(form)
		const quarter = ["first", "second", "third", "fourth"].indexOf(form.quarter) + 1
		const formNo = currentRecord?.formNo ?? `BIR-2550Q-${form.yearEndedYear}-Q${quarter}`
		const saved = await persistDraft({
			id: currentRecord?.id,
			branchId: currentRecord?.branchId ?? undefined,
			reportRunId: preparedReportId ?? currentRecord?.reportRunId ?? undefined,
			formNumber: formNo,
			filingYear: Number(form.yearEndedYear),
			periodStart: form.periodFrom,
			periodEnd: form.periodTo,
			formData: data as unknown as { [key: string]: unknown },
			templatePath: BIR_2550Q_TEMPLATE_URL,
			status: currentRecord?.status === "generated" ? "generated" : "draft",
		})
		if (!saved) return
		toast.success("BIR Form 2550Q draft updated.")
		setOpen(false)
	}

	async function download() {
		if (Object.keys(validateBir2550QForm(form)).length) {
			toast.error("Correct the highlighted 2550Q fields before downloading.", {
				position: "top-center",
			})
			return
		}
		setGenerating(true)
		try {
			if (!(await sourceGuard.verify())) return
			const bytes = await buildFilledBir2550Q(form, template ?? undefined)
			const url = URL.createObjectURL(pdf2550QBlobFromBytes(bytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-2550q-${form.taxpayerTin}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			window.setTimeout(() => URL.revokeObjectURL(url), 1000)
			toast.success("Filled BIR Form 2550Q downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 2550Q.")
		} finally {
			setGenerating(false)
		}
	}

	const filtered = records.filter(record => {
		if (status !== "all" && record.status !== status) return false
		const needle = search.trim().toLowerCase()
		return (
			!needle || `${record.formNo} ${JSON.stringify(record.data)}`.toLowerCase().includes(needle)
		)
	})
	const periodRecord = records.find(
		record =>
			record.branchId === null &&
			record.data.periodFrom === selectedPeriod.periodFrom &&
			record.data.periodTo === selectedPeriod.periodTo
	)
	const lockedPeriod = periodRecord && !["draft", "generated"].includes(periodRecord.status)
	const sourceSummary = vatPreviewQuery.data?.summary

	return (
		<PsmsModulePage
			title={meta.title}
			description=""
			breadcrumbs={[
				{ label: "Dashboard", href: "/dashboard" },
				{ label: "Quanby Computerized Accounting System", href: "/accounting" },
				{ label: "BIR Forms", href: "/accounting/bir-forms" },
				{ label: meta.formNo },
			]}
			headerChildren={
				<div className="flex flex-wrap items-center justify-end gap-2">
					<Button
						type="button"
						onClick={generateFromPostedBooks}
						disabled={
							autoGenerating ||
							recordsQuery.isFetching ||
							recordsQuery.isError ||
							(!lockedPeriod && (vatPreviewQuery.isFetching || vatPreviewQuery.isError))
						}
					>
						{autoGenerating
							? "Generating 2550Q…"
							: lockedPeriod
								? "View saved return"
								: "Generate from posted books"}
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				{(recordsQuery.isError || vatPreviewQuery.isError) && (
					<div
						role="alert"
						className="border-destructive text-destructive rounded-lg border p-4 text-sm"
					>
						Unable to load return data. Please retry before generating a return.{" "}
						<Button
							variant="outline"
							onClick={() => {
								void recordsQuery.refetch()
								void vatPreviewQuery.refetch()
							}}
						>
							Retry
						</Button>
					</div>
				)}
				{lockedPeriod && (
					<div className="bg-muted/40 rounded-lg border p-4 text-sm">
						<strong>
							{FORM_STATUS_LABELS[periodRecord.status]} return · {selectedPeriod.label}
						</strong>
						<p className="text-muted-foreground mt-1">
							This saved snapshot is read-only. The live book totals below may differ because of
							later postings or return adjustments. Generating again will not overwrite it.
						</p>
					</div>
				)}

				<div className="space-y-3">
					<div className="w-full space-y-1.5 sm:w-64">
						<Label>Return period</Label>
						<Select
							value={selectedPeriod.key}
							disabled={autoGenerating || isSaving}
							onValueChange={value => {
								preparationRequest.current += 1
								setReturnPeriodKey(value ?? selectedPeriod.key)
							}}
						>
							<SelectTrigger className="w-full" aria-label="2550Q return period">
								<SelectValue>{selectedPeriod.label}</SelectValue>
							</SelectTrigger>
							<SelectContent>
								{returnPeriods.map(period => (
									<SelectItem key={period.key} value={period.key}>
										{period.label}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
					<details className="text-muted-foreground text-xs">
						<summary className="w-fit cursor-pointer py-1">View book totals</summary>
						{vatPreviewQuery.isLoading ? (
							<p role="status" className="mt-2">
								Loading journal totals for {selectedPeriod.label}…
							</p>
						) : vatPreviewQuery.isError ? (
							<p role="alert" className="text-destructive mt-2">
								Journal totals could not be loaded. Retry before generating this return.
							</p>
						) : vatPreviewQuery.data?.sourceCount === 0 ? (
							<p className="mt-2">
								No posted Sales Book, Cash Receipts, Purchases Book, or Cash Disbursements rows for{" "}
								{selectedPeriod.label}.
							</p>
						) : (
							<>
								<dl className="mt-2 grid gap-3 sm:grid-cols-4">
									{[
										["Output VAT", sourceSummary?.outputVat],
										["Input VAT", sourceSummary?.inputVat],
										["VAT before adjustments", sourceSummary?.vatPayable],
									].map(([label, amount]) => (
										<div key={label}>
											<dt>{label}</dt>
											<dd className="text-foreground mt-1 font-medium tabular-nums">
												{amount === undefined ? "—" : `PHP ${formatMoney(Number(amount))}`}
											</dd>
										</div>
									))}
									<div>
										<dt>Posted source records</dt>
										<dd className="text-foreground mt-1 font-medium tabular-nums">
											{vatPreviewQuery.data?.sourceCount ?? "—"}
										</dd>
									</div>
								</dl>
								<dl className="mt-3 grid gap-3 sm:grid-cols-4">
									{(
										[
											["sales_book", "Sales Book"],
											["cash_receipts", "Cash Receipts"],
											["purchases_book", "Purchases Book"],
											["cash_disbursements", "Cash Disbursements"],
										] as const
									).map(([kind, label]) => {
										const posted = sourceSummary?.journalCounts?.[kind] ?? 0
										const included = sourceSummary?.includedJournalCounts?.[kind] ?? 0
										return (
											<div key={kind}>
												<dt>{label}</dt>
												<dd className="text-foreground mt-1 font-medium tabular-nums">
													{posted} posted, {included} in the VAT totals
												</dd>
											</div>
										)
									})}
								</dl>
								<p className="mt-3">
									Totals use the Sales Book, Cash Receipts, Purchases Book, and Cash Disbursements
									for {selectedPeriod.periodFrom} to {selectedPeriod.periodTo}. A cash receipt or
									disbursement that settles an invoice already on the sales or purchases book is not
									added again. Importations, capital goods, and zero-rated purchases that the books
									cannot separate stay manual.
								</p>
							</>
						)}
					</details>
				</div>

				<Card className="gap-0 overflow-hidden rounded-lg py-0 shadow-none">
					<div className="border-b p-4">
						<div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]">
							<div className="space-y-1.5">
								<Label htmlFor="vat-search">Search</Label>
								<Input
									id="vat-search"
									value={search}
									onChange={event => setSearch(event.target.value)}
									placeholder="Search 2550Q records"
								/>
							</div>
							<div className="space-y-1.5">
								<Label>Status</Label>
								<Select value={status} onValueChange={value => setStatus(value as typeof status)}>
									<SelectTrigger className="w-full" aria-label="Filter by status">
										<SelectValue>
											{status === "all" ? "All statuses" : FORM_STATUS_LABELS[status]}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="all">All statuses</SelectItem>
										{(Object.keys(FORM_STATUS_LABELS) as VatReturnStatus[]).map(value => (
											<SelectItem key={value} value={value}>
												{FORM_STATUS_LABELS[value]}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
						</div>
					</div>

					<CardContent className="p-0">
						{recordsQuery.isLoading ? (
							<span role="status" className="sr-only">
								Loading saved VAT returns…
							</span>
						) : null}
						<RecordTableViewport className="overflow-x-auto">
							<table className="w-full min-w-[840px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										{[
											"Form No.",
											"Taxpayer",
											"TIN",
											"Quarter",
											"Source",
											"Net VAT",
											"Amount Payable",
											"Status",
											"Action",
										].map(label => (
											<th
												key={label}
												className={`px-4 py-3 font-medium whitespace-nowrap ${["Net VAT", "Amount Payable"].includes(label) ? "text-right" : ""}`}
											>
												{label}
											</th>
										))}
									</tr>
								</thead>
								<tbody>
									{recordsQuery.isLoading ? <TableSkeletonRows columnCount={9} /> : null}
									{filtered.map(record => {
										const calculated = calculateBir2550Q(record.data)
										return (
											<tr
												key={record.id}
												className="hover:bg-muted/30 border-b transition-colors last:border-b-0"
											>
												<td className="px-4 py-3 font-medium">{record.formNo}</td>
												<td className="px-4 py-3">{record.data.taxpayerName}</td>
												<td className="px-4 py-3 tabular-nums">{record.data.taxpayerTin}</td>
												<td className="px-4 py-3">
													{record.data.yearEndedYear} · {quarterLabel(record.data.quarter)}
												</td>
												<td className="text-muted-foreground px-4 py-3">
													{record.reportRunId ? "Posted books" : "Legacy record"}
												</td>
												<td className="px-4 py-3 text-right tabular-nums">
													{formatMoney(calculated.netVatPayable)}
												</td>
												<td className="px-4 py-3 text-right tabular-nums">
													{formatMoney(calculated.totalAmountPayable)}
												</td>
												<td className="px-4 py-3">
													<Badge
														variant={
															record.status === "finalized" || record.status === "submitted"
																? "default"
																: "outline"
														}
													>
														{FORM_STATUS_LABELS[record.status]}
													</Badge>
												</td>
												<td className="px-4 py-3">
													<Button type="button" variant="outline" onClick={() => editForm(record)}>
														Open
													</Button>
												</td>
											</tr>
										)
									})}
									{!recordsQuery.isLoading && filtered.length === 0 ? (
										<tr>
											<td className="text-muted-foreground px-4 py-8 text-center" colSpan={9}>
												No generated 2550Q records match the current filters.
											</td>
										</tr>
									) : null}
								</tbody>
							</table>
						</RecordTableViewport>
					</CardContent>
				</Card>
			</div>

			<Bir2550QFormModal
				open={open}
				editing={Boolean(editingId)}
				sourceGenerated={Boolean(preparedReportId ?? currentRecord?.reportRunId)}
				form={form}
				onFormChange={setForm}
				onOpenChange={nextOpen => {
					if (!nextOpen) preparationRequest.current += 1
					setOpen(nextOpen)
				}}
				onSave={save}
				onDownload={download}
				isGenerating={generating}
				readOnly={Boolean(currentRecord && !["draft", "generated"].includes(currentRecord.status))}
				isSaving={isSaving}
				previewSource={preview}
				downloadDisabled={!sourceGuard.ready}
				previewError={sourceGuard.reason ?? previewError}
			/>
		</PsmsModulePage>
	)
}
