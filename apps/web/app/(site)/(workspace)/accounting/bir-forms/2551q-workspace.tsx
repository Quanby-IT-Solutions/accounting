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
import { useRealtimeRefresh } from "@/services/realtime/use-realtime-refresh"
import { getBirFormCatalogEntry } from "@/features/accounting-fmis/bir-form-catalog"
import { useBirFormWorkspace } from "@/features/bir-compliance/api/use-bir-form-workspace"
import { useValidatedBirSource } from "@/features/bir-compliance/api/use-validated-bir-source"
import {
	birCalendarQuarterPeriods,
	birFormFilingPeriod,
	hasInvalidDraftFields,
} from "@/features/bir-compliance/lib/form-draft"

import { TableSkeletonRows } from "../components/table-skeleton-rows"
import { Bir2551QFormModal } from "./2551q-form-modal"
import {
	calculateBir2551Q,
	createBlankBir2551QForm,
	formatMoney,
	quarterLabel,
	validateBir2551QForm,
	type Bir2551QFormData,
} from "./2551q-model"
import {
	BIR_2551Q_OVERLAY_REVISION,
	BIR_2551Q_TEMPLATE_URL,
	buildFilledBir2551Q,
	pdf2551QBlobFromBytes,
	pdf2551QDataUrlFromBytes,
} from "./2551q-pdf"

type Bir2551QRecord = {
	id: number
	branchId: number | null
	formNo: string
	data: Bir2551QFormData
	status: string
	reportRunId: number | null
}

type BusinessTaxRegime = "loading" | "unconfigured" | "vat" | "non_vat"

function normalizeTaxRegime(value: unknown): BusinessTaxRegime {
	const normalized = String(value ?? "")
		.trim()
		.toLowerCase()
		.replace(/[ -]+/g, "_")
	if (normalized === "vat" || normalized === "vat_registered") return "vat"
	if (normalized === "non_vat" || normalized === "nonvat") return "non_vat"
	return "unconfigured"
}

function asBir2551QFormData(value: Record<string, unknown>): Bir2551QFormData {
	return { ...createBlankBir2551QForm(), ...value } as Bir2551QFormData
}

function quarterPeriod(
	data: Pick<Bir2551QFormData, "quarter" | "yearEndedYear" | "periodType" | "yearEndedMonth">
) {
	const { periodStart, periodEnd } = birFormFilingPeriod(data)
	return { periodStart, periodEnd }
}

export function Bir2551QWorkspace() {
	const meta = getBirFormCatalogEntry("2551q")
	const { persistDraft, prefillMutation, persistedRecords, recordsQuery, isSaving } =
		useBirFormWorkspace("2551Q", true)
	const [form, setForm] = useState(() => createBlankBir2551QForm())
	const [search, setSearch] = useState("")
	const [status, setStatus] = useState("all")
	const [open, setOpen] = useState(false)
	const [editingId, setEditingId] = useState<number | null>(null)
	const [reportRunId, setReportRunId] = useState<number | null>(null)
	const [generating, setGenerating] = useState(false)
	const [template, setTemplate] = useState<ArrayBuffer | null>(null)
	const [preview, setPreview] = useState(BIR_2551Q_TEMPLATE_URL)
	const [previewError, setPreviewError] = useState<string | null>(null)
	const [taxRegime, setTaxRegime] = useState<BusinessTaxRegime>("loading")
	const preparationRequest = useRef(0)
	const returnPeriods = birCalendarQuarterPeriods()
	const [returnPeriodKey, setReturnPeriodKey] = useState(() => returnPeriods[1]!.key)
	const selectedPeriod =
		returnPeriods.find(period => period.key === returnPeriodKey) ?? returnPeriods[1]!
	const records: Bir2551QRecord[] = persistedRecords.map(record => ({
		id: record.id,
		branchId: record.branchId,
		formNo: record.formNumber,
		data: asBir2551QFormData(record.formData),
		status: record.status,
		reportRunId: record.reportRunId,
	}))
	const selectedRecord = records.find(record => {
		if (record.branchId !== null) return false
		try {
			const period = quarterPeriod(record.data)
			return (
				period.periodStart === selectedPeriod.periodStart &&
				period.periodEnd === selectedPeriod.periodEnd
			)
		} catch {
			return false
		}
	})
	const editingRecord = editingId ? records.find(record => record.id === editingId) : undefined
	const sourceGuard = useValidatedBirSource(open ? reportRunId : null, "2551Q")
	const [realtimeRevision, setRealtimeRevision] = useState(0)
	useRealtimeRefresh(() => setRealtimeRevision(value => value + 1))

	useEffect(() => {
		let active = true
		void fetch("/api/setup/module-records?module=company-profile", { cache: "no-store" })
			.then(async response => {
				if (!response.ok) throw new Error("Unable to load Company Profile.")
				return (await response.json()) as { records?: Array<{ businessTaxRegime?: unknown }> }
			})
			.then(payload => {
				if (active) setTaxRegime(normalizeTaxRegime(payload.records?.[0]?.businessTaxRegime))
			})
			.catch(() => {
				if (active) setTaxRegime("unconfigured")
			})
		return () => {
			active = false
		}
	}, [realtimeRevision])

	useEffect(() => {
		let active = true
		void fetch(BIR_2551Q_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) throw new Error("The BIR Form 2551Q template could not be loaded.")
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
			setPreview(BIR_2551Q_TEMPLATE_URL)
			return
		}
		let active = true
		const timer = window.setTimeout(() => {
			void buildFilledBir2551Q(form, template)
				.then(bytes => {
					if (active) {
						setPreview(pdf2551QDataUrlFromBytes(bytes))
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
		}
	}, [form, open, template, BIR_2551Q_OVERLAY_REVISION, sourceGuard.ready])

	async function createForm(refresh = false) {
		if (taxRegime !== "non_vat") {
			toast.error("Automatic 2551Q preparation requires a Non-VAT company registration.")
			return
		}
		if (prefillMutation.isPending) return
		const request = ++preparationRequest.current
		const period = selectedPeriod
		const existing = selectedRecord
		if (existing && (!refresh || !["draft", "generated"].includes(existing.status))) {
			editForm(existing)
			return
		}
		try {
			const result = await prefillMutation.mutateAsync({
				formType: "2551Q",
				periodStart: period.periodStart,
				periodEnd: period.periodEnd,
			})
			if (request !== preparationRequest.current) return
			if (!result.supported || !result.reportRun) {
				throw new Error(result.reason ?? "Unable to generate the percentage-tax return.")
			}
			const sourceKeys = [
				"periodType",
				"yearEndedMonth",
				"yearEndedYear",
				"quarter",
				"scheduleRows",
			]
			const data = asBir2551QFormData(
				existing
					? {
							...structuredClone(existing.data),
							...Object.fromEntries(sourceKeys.map(key => [key, result.formData[key]])),
						}
					: result.formData
			)
			if (hasInvalidDraftFields(data, validateBir2551QForm(data))) {
				toast.warning(
					"Review the highlighted automatically filled details before saving this draft.",
					{ position: "top-center" }
				)
			}
			if (Number(result.reportRun.summary.sourceCount ?? 0) === 0) {
				toast.warning(
					"No posted source records were found for this quarter. Verify your books and any nil-filing obligation before completing this return.",
					{ duration: 10000 }
				)
			}
			setForm(data)
			setEditingId(existing?.id ?? null)
			setReportRunId(result.reportRun.id)
			setPreview(BIR_2551Q_TEMPLATE_URL)
			setOpen(true)
		} catch (error) {
			if (request !== preparationRequest.current) return
			toast.error(error instanceof Error ? error.message : "Unable to generate the 2551Q draft.")
		}
	}

	function editForm(record: Bir2551QRecord) {
		preparationRequest.current += 1
		setForm(structuredClone(record.data))
		setEditingId(record.id)
		setReportRunId(record.reportRunId)
		setPreview(BIR_2551Q_TEMPLATE_URL)
		setOpen(true)
	}

	async function save() {
		if (isSaving) return
		if (taxRegime !== "non_vat") {
			toast.error("Saved percentage-tax returns are read-only for this company registration.")
			return
		}
		if (hasInvalidDraftFields(form, validateBir2551QForm(form))) {
			toast.error("Correct the highlighted 2551Q fields before saving.", { position: "top-center" })
			return
		}
		if (editingId && !editingRecord) {
			toast.error("The saved form could not be found. Reload the records before editing.")
			return
		}
		if (editingRecord && !["draft", "generated"].includes(editingRecord.status)) {
			toast.error("Reviewed, finalized, filed, and voided returns are read-only.")
			return
		}
		const data = structuredClone(form)
		let period: ReturnType<typeof quarterPeriod>
		try {
			period = quarterPeriod(form)
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Enter a valid filing period.")
			return
		}
		const quarter = ["first", "second", "third", "fourth"].indexOf(form.quarter) + 1
		const formNo = editingRecord
			? editingRecord.formNo
			: `BIR-2551Q-${form.yearEndedYear}-Q${quarter}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`
		const saved = await persistDraft({
			id: editingRecord?.id,
			branchId: editingRecord?.branchId ?? undefined,
			reportRunId: reportRunId ?? undefined,
			formNumber: formNo,
			filingYear: Number(form.yearEndedYear),
			...period,
			formData: data as unknown as { [key: string]: unknown },
			templatePath: BIR_2551Q_TEMPLATE_URL,
			status: editingRecord?.status === "generated" ? "generated" : "draft",
		})
		if (!saved) return
		setEditingId(saved.id)
		toast.success(editingRecord ? "BIR Form 2551Q draft updated." : "BIR Form 2551Q draft saved.")
		setOpen(false)
	}

	async function download() {
		if (Object.keys(validateBir2551QForm(form)).length) {
			toast.error("Correct the highlighted 2551Q fields before downloading.", {
				position: "top-center",
			})
			return
		}
		setGenerating(true)
		try {
			if (!(await sourceGuard.verify())) return
			const bytes = await buildFilledBir2551Q(form, template ?? undefined)
			const url = URL.createObjectURL(pdf2551QBlobFromBytes(bytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-2551q-${form.taxpayerTin}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			window.setTimeout(() => URL.revokeObjectURL(url), 1000)
			toast.success("Filled BIR Form 2551Q downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 2551Q.")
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

	const isEligible = taxRegime === "non_vat"
	const setupRequired = taxRegime === "unconfigured"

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
					{selectedRecord && ["draft", "generated"].includes(selectedRecord.status) && (
						<Button
							variant="outline"
							onClick={() => void createForm(true)}
							disabled={
								recordsQuery.isFetching ||
								recordsQuery.isError ||
								prefillMutation.isPending ||
								isSaving ||
								!isEligible
							}
						>
							Refresh from posted books
						</Button>
					)}

					<Button
						type="button"
						onClick={() => void createForm()}
						disabled={
							recordsQuery.isPending ||
							recordsQuery.isError ||
							prefillMutation.isPending ||
							isSaving ||
							!isEligible
						}
					>
						{prefillMutation.isPending ? "Preparing 2551Q…" : "Create BIR Form 2551Q"}
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				{taxRegime !== "loading" && !isEligible && (
					<div
						role="status"
						className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100"
					>
						<strong>
							{setupRequired
								? "Business tax registration is not configured."
								: "2551Q is unavailable for this company."}
						</strong>{" "}
						{setupRequired
							? "Configure the company as Non-VAT to prepare a quarterly percentage-tax return."
							: "This company is VAT registered. Use BIR Form 2550Q for its quarterly VAT return."}{" "}
						Saved returns remain available below for reference; automatic preparation and editing
						are disabled.{" "}
						<a
							className="underline underline-offset-2"
							href={setupRequired ? "/accounting/company-profile" : "/accounting/bir-forms/2550q"}
						>
							{setupRequired ? "Open Company Profile" : "Open 2550Q"}
						</a>
					</div>
				)}
				<div className="w-full space-y-1.5 sm:w-64">
					<Label>Return period</Label>
					<Select
						value={selectedPeriod.key}
						onValueChange={value => {
							preparationRequest.current += 1
							setReturnPeriodKey(value ?? selectedPeriod.key)
						}}
						disabled={prefillMutation.isPending || !isEligible}
					>
						<SelectTrigger className="mt-2 w-full sm:w-64" aria-label="2551Q return period">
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
				{recordsQuery.isError ? (
					<div
						role="alert"
						className="border-destructive text-destructive rounded-lg border p-4 text-sm"
					>
						Unable to load saved percentage-tax returns.{" "}
						<Button variant="outline" size="sm" onClick={() => void recordsQuery.refetch()}>
							Retry
						</Button>
					</div>
				) : null}

				<div className="space-y-3">
					<div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]">
						<div className="space-y-1.5">
							<Label htmlFor="percentage-search">Search</Label>
							<Input
								id="percentage-search"
								value={search}
								onChange={event => setSearch(event.target.value)}
								placeholder="Search 2551Q records"
							/>
						</div>
						<div className="space-y-1.5">
							<Label>Status</Label>
							<Select value={status} onValueChange={value => setStatus(value as typeof status)}>
								<SelectTrigger aria-label="Filter by status">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">All statuses</SelectItem>
									<SelectItem value="draft">Draft</SelectItem>
									<SelectItem value="generated">Generated</SelectItem>
									<SelectItem value="reviewed">Reviewed</SelectItem>
									<SelectItem value="finalized">Finalized</SelectItem>
									<SelectItem value="submitted">Filed</SelectItem>
								</SelectContent>
							</Select>
						</div>
					</div>
				</div>

				<Card className="gap-0 overflow-hidden rounded-lg py-0 shadow-none">
					<CardContent className="p-0">
						{recordsQuery.isPending ? (
							<span role="status" className="sr-only">
								Loading saved percentage tax returns…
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
											"Tax Due",
											"Amount Payable",
											"Status",
											"Action",
										].map(label => (
											<th key={label} className="px-4 py-3 font-medium">
												{label}
											</th>
										))}
									</tr>
								</thead>
								<tbody>
									{recordsQuery.isPending ? (
										<TableSkeletonRows columnCount={8} />
									) : !recordsQuery.isError && filtered.length === 0 ? (
										<tr>
											<td colSpan={8} className="text-muted-foreground p-5">
												No saved returns match these filters.
											</td>
										</tr>
									) : null}
									{filtered.map(record => {
										const calculated = calculateBir2551Q(record.data)
										return (
											<tr key={record.id} className="border-b last:border-b-0">
												<td className="px-4 py-3 font-medium">{record.formNo}</td>
												<td className="px-4 py-3">{record.data.taxpayerName}</td>
												<td className="px-4 py-3 tabular-nums">{record.data.taxpayerTin}</td>
												<td className="px-4 py-3">{quarterLabel(record.data.quarter)}</td>
												<td className="px-4 py-3 text-right tabular-nums">
													{formatMoney(calculated.totalTaxDue)}
												</td>
												<td className="px-4 py-3 text-right tabular-nums">
													{formatMoney(calculated.totalAmountPayable)}
												</td>
												<td className="px-4 py-3">
													<Badge
														variant={
															["finalized", "submitted"].includes(record.status)
																? "default"
																: "outline"
														}
													>
														{record.status}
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
								</tbody>
							</table>
						</RecordTableViewport>
					</CardContent>
				</Card>
			</div>

			<Bir2551QFormModal
				open={open}
				editing={Boolean(editingId)}
				form={form}
				onFormChange={setForm}
				onOpenChange={nextOpen => {
					if (!nextOpen) preparationRequest.current += 1
					setOpen(nextOpen)
				}}
				onSave={save}
				onDownload={download}
				isGenerating={generating}
				isSaving={isSaving}
				sourceGenerated={Boolean(reportRunId)}
				readOnly={
					!isEligible ||
					Boolean(editingRecord && !["draft", "generated"].includes(editingRecord.status))
				}
				previewSource={preview}
				downloadDisabled={!sourceGuard.ready}
				previewError={sourceGuard.reason ?? previewError}
			/>
		</PsmsModulePage>
	)
}
