"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/core/components/ui/card"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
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
				| Partial<Bir2550QFormData["individualSignatory"]>
				| undefined),
		},
		nonIndividualSignatory: {
			...blank.nonIndividualSignatory,
			...(value.nonIndividualSignatory as
				| Partial<Bir2550QFormData["nonIndividualSignatory"]>
				| undefined),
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
	const [autoGenerating, setAutoGenerating] = useState(false)
	const [generating, setGenerating] = useState(false)
	const [template, setTemplate] = useState<ArrayBuffer | null>(null)
	const [preview, setPreview] = useState("")
	const [previewError, setPreviewError] = useState<string | null>(null)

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
	}, [form, open, template])

	const records: VatReturnRecord[] = persistedRecords.map(record => ({
		id: record.id,
		formNo: record.formNumber,
		data: asBir2550QFormData(record.formData),
		status: record.status as VatReturnStatus,
		reportRunId: record.reportRunId,
	}))
	const currentRecord = editingId ? records.find(record => record.id === editingId) : undefined

	function editForm(record: VatReturnRecord) {
		setForm(structuredClone(record.data))
		setEditingId(record.id)
		setPreview("")
		setOpen(true)
	}

	async function generateFromPostedBooks() {
		setAutoGenerating(true)
		try {
			const existing = records.find(
				record =>
					record.data.periodFrom === selectedPeriod.periodFrom &&
					record.data.periodTo === selectedPeriod.periodTo
			)
			if (existing && !["draft", "generated"].includes(existing.status)) {
				editForm(existing)
				return
			}
			if (!vatPreviewQuery.data || vatPreviewQuery.data.sourceCount === 0) {
				toast.error(
					"There are no posted Sales Book or Purchases Book records in this return period."
				)
				return
			}

			const prefill = await prefillMutation.mutateAsync({
				formType: "2550Q",
				periodStart: selectedPeriod.periodFrom,
				periodEnd: selectedPeriod.periodTo,
			})
			if (!prefill.supported || !prefill.reportRun) {
				throw new Error(prefill.reason ?? "Unable to prepare the VAT return from posted books.")
			}
			const data = asBir2550QFormData({ ...existing?.data, ...prefill.formData })
			const saved = await persistDraft({
				id: existing?.id,
				reportRunId: prefill.reportRun.id,
				formNumber:
					existing?.formNo ?? `BIR-2550Q-${selectedPeriod.year}-Q${selectedPeriod.quarter}`,
				filingYear: selectedPeriod.year,
				periodStart: selectedPeriod.periodFrom,
				periodEnd: selectedPeriod.periodTo,
				formData: data as unknown as Record<string, unknown>,
				templatePath: BIR_2550Q_TEMPLATE_URL,
				status: "generated",
			})
			if (!saved) return
			setForm(data)
			setEditingId(saved.id)
			toast.success(
				`Generated 2550Q draft from ${prefill.reportRun.summary.sourceCount ?? vatPreviewQuery.data?.sourceCount ?? 0} posted source records.`
			)
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Unable to generate the 2550Q draft.")
		} finally {
			setAutoGenerating(false)
		}
	}

	async function save() {
		if (Object.keys(validateBir2550QForm(form)).length) {
			toast.error("Correct the highlighted 2550Q fields before saving.")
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
			reportRunId: currentRecord?.reportRunId ?? undefined,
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
			toast.error("Correct the highlighted 2550Q fields before downloading.")
			return
		}
		setGenerating(true)
		try {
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
			record.data.periodFrom === selectedPeriod.periodFrom &&
			record.data.periodTo === selectedPeriod.periodTo
	)
	const lockedPeriod = periodRecord && !["draft", "generated"].includes(periodRecord.status)
	const sourceSummary = vatPreviewQuery.data?.summary

	return (
		<PsmsModulePage
			title={meta.title}
			description={meta.description}
			breadcrumbs={[
				{ label: "Dashboard", href: "/dashboard" },
				{ label: "Quanby POS + Accounting", href: "/accounting" },
				{ label: "BIR Forms", href: "/accounting/bir-forms" },
				{ label: meta.formNo },
			]}
			headerChildren={
				<div className="flex flex-wrap items-center justify-end gap-2">
					<Badge>Posted-books calculation</Badge>
					<Badge variant="outline">{records.length} records</Badge>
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

				<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
					{[
						[
							"Output VAT · Sales",
							sourceSummary ? `PHP ${formatMoney(Number(sourceSummary.outputVat))}` : "Loading…",
						],
						[
							"Input VAT · Purchases",
							sourceSummary ? `PHP ${formatMoney(Number(sourceSummary.inputVat))}` : "Loading…",
						],
						[
							"Book VAT before adjustments",
							sourceSummary ? `PHP ${formatMoney(Number(sourceSummary.vatPayable))}` : "Loading…",
						],
						["Posted source records", vatPreviewQuery.data?.sourceCount ?? "—"],
					].map(([label, value]) => (
						<div key={label} className="bg-card rounded-lg border p-4">
							<div className="text-muted-foreground text-xs font-medium">{label}</div>
							<div className="mt-1 text-xl font-semibold">{value}</div>
						</div>
					))}
				</div>

				<div className="overflow-hidden rounded-lg border border-sky-200 bg-sky-50/50">
					<div className="border-b border-sky-100 bg-sky-100/70 px-4 py-3">
						<p className="text-sm font-semibold text-slate-900">System VAT source register</p>
						<p className="mt-1 text-xs text-slate-600">
							Output VAT comes from posted Sales Book documents. Creditable input VAT comes from
							posted Purchases Book documents. Cash collections and disbursements are excluded to
							prevent double counting.
						</p>
					</div>
					<div className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_240px_180px]">
						<div className="space-y-1.5">
							<Label>Return period</Label>
							<Select
								value={selectedPeriod.key}
								onValueChange={value => setReturnPeriodKey(value ?? selectedPeriod.key)}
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
						<div className="space-y-1.5">
							<Label>Sales / output VAT</Label>
							<div className="bg-background rounded-md border px-3 py-2 text-sm font-semibold tabular-nums">
								{sourceSummary ? `PHP ${formatMoney(Number(sourceSummary.outputVat))}` : "Loading…"}
							</div>
						</div>
						<div className="space-y-1.5">
							<Label>Purchases / input VAT</Label>
							<div className="bg-background rounded-md border px-3 py-2 text-sm font-semibold tabular-nums">
								{sourceSummary ? `PHP ${formatMoney(Number(sourceSummary.inputVat))}` : "Loading…"}
							</div>
						</div>
					</div>
				</div>

				<Card className="overflow-hidden">
					<CardHeader className="border-b">
						<CardTitle>BIR Form No. 2550Q - Quarterly VAT Return Records</CardTitle>
						<CardDescription>
							Saved snapshots · Amounts in PHP · Review supporting schedules before filing.
						</CardDescription>
					</CardHeader>
					<div className="border-b p-4">
						<div className="grid gap-3 sm:grid-cols-[1fr_220px]">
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
						<div className="overflow-x-auto">
							<table className="w-full min-w-[980px] text-sm">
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
									{recordsQuery.isLoading && (
										<tr>
											<td colSpan={9} className="p-5">
												<div role="status" className="bg-muted h-20 animate-pulse rounded">
													Loading saved returns…
												</div>
											</td>
										</tr>
									)}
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
						</div>
					</CardContent>
				</Card>
			</div>

			<Bir2550QFormModal
				open={open}
				editing={Boolean(editingId)}
				sourceGenerated={Boolean(currentRecord?.reportRunId)}
				form={form}
				onFormChange={setForm}
				onOpenChange={setOpen}
				onSave={save}
				onDownload={download}
				isGenerating={generating}
				readOnly={Boolean(currentRecord && !["draft", "generated"].includes(currentRecord.status))}
				isSaving={isSaving}
				previewSource={preview}
				previewError={previewError}
			/>
		</PsmsModulePage>
	)
}
