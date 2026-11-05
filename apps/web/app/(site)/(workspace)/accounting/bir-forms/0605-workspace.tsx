"use client"

import { useEffect, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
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
import { useBirReportQuery } from "@/features/bir-compliance/api/use-bir-compliance"
import { useBirFormWorkspace } from "@/features/bir-compliance/api/use-bir-form-workspace"
import { useCompanyHeaderPrefill } from "@/features/bir-compliance/api/use-company-header-prefill"
import { useValidatedBirSource } from "@/features/bir-compliance/api/use-validated-bir-source"

import { TableSkeletonRows } from "../components/table-skeleton-rows"
import { Bir0605FormModal } from "./0605-form-modal"
import {
	calculateTotalAmount,
	createBlankBir0605Form,
	formatMoney,
	validateBir0605Form,
	yearEndedLabel,
	type Bir0605FormData,
} from "./0605-model"
import {
	BIR_0605_TEMPLATE_URL,
	buildFilledBir0605,
	pdfBlobFromBytes,
	pdfDataUrlFromBytes,
} from "./0605-pdf"

type PaymentRecord = {
	id: number
	formNo: string
	data: Bir0605FormData
	status: string
	reportRunId: number | null
	branchId: number | null
	periodStart: string | null
	periodEnd: string | null
}

function asBir0605FormData(value: Record<string, unknown>): Bir0605FormData {
	const blank = createBlankBir0605Form()
	const quarterMap: Record<string, Bir0605FormData["quarter"]> = {
		first: "1st",
		second: "2nd",
		third: "3rd",
		fourth: "4th",
	}
	return {
		...blank,
		...value,
		quarter:
			quarterMap[String(value.quarter ?? "").toLowerCase()] ??
			(value.quarter as Bir0605FormData["quarter"]) ??
			blank.quarter,
	} as Bir0605FormData
}

function currentYear(form: Bir0605FormData) {
	return (
		Number(form.yearEndedYear) ||
		Number(
			new Intl.DateTimeFormat("en", { timeZone: "Asia/Manila", year: "numeric" }).format(new Date())
		)
	)
}

export function Bir0605Workspace() {
	const [search, setSearch] = useState("")
	const [status, setStatus] = useState("all")
	const meta = getBirFormCatalogEntry("0605")
	const searchParams = useSearchParams()
	const linkedReportParam = Number(searchParams.get("reportRunId")) || null
	const linkedReportQuery = useBirReportQuery(linkedReportParam)
	const { persistDraft, prefillMutation, persistedRecords, recordsQuery, isSaving } =
		useBirFormWorkspace("0605")
	const companyHeader = useCompanyHeaderPrefill("0605")
	const [form, setForm] = useState<Bir0605FormData>(() => createBlankBir0605Form())
	const [open, setOpen] = useState(false)
	const [editingId, setEditingId] = useState<number | null>(null)
	const [linkedReportId, setLinkedReportId] = useState<number | null>(null)
	const [generating, setGenerating] = useState(false)
	const [template, setTemplate] = useState<ArrayBuffer | null>(null)
	const [preview, setPreview] = useState(BIR_0605_TEMPLATE_URL)
	const [previewError, setPreviewError] = useState<string | null>(null)
	const attemptedLinkedReport = useRef<number | null>(null)
	const preparationRequest = useRef(0)

	const records: PaymentRecord[] = persistedRecords.map(record => ({
		id: record.id,
		formNo: record.formNumber,
		data: asBir0605FormData(record.formData),
		status: record.status,
		reportRunId: record.reportRunId,
		branchId: record.branchId,
		periodStart: record.periodStart,
		periodEnd: record.periodEnd,
	}))
	const editingRecord = editingId ? records.find(record => record.id === editingId) : undefined
	const sourceGuard = useValidatedBirSource(open ? linkedReportId : null, "0605")

	useEffect(() => {
		let active = true
		void fetch(BIR_0605_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) throw new Error("The BIR Form 0605 template could not be loaded.")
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
			setPreview(BIR_0605_TEMPLATE_URL)
			return
		}
		let active = true
		const timer = window.setTimeout(() => {
			void buildFilledBir0605(form, template)
				.then(bytes => {
					if (active) {
						setPreview(pdfDataUrlFromBytes(bytes))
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
	}, [form, open, template, sourceGuard.ready])

	useEffect(() => {
		if (
			!linkedReportParam ||
			!linkedReportQuery.data ||
			attemptedLinkedReport.current === linkedReportParam
		)
			return
		attemptedLinkedReport.current = linkedReportParam
		const request = ++preparationRequest.current
		setEditingId(null)
		void prefillMutation
			.mutateAsync({
				formType: "0605",
				reportRunId: linkedReportParam,
				periodStart: linkedReportQuery.data.periodStart,
				periodEnd: linkedReportQuery.data.periodEnd,
				branchId: linkedReportQuery.data.branchId ?? undefined,
			})
			.then(result => {
				if (request !== preparationRequest.current) return
				if (!result.supported)
					throw new Error(result.reason ?? "Unable to prepare the linked payment form.")
				setForm(asBir0605FormData(result.formData))
				setLinkedReportId(linkedReportParam)
				setOpen(true)
			})
			.catch(error => {
				if (request !== preparationRequest.current) return
				setOpen(false)
				setLinkedReportId(null)
				toast.error(
					error instanceof Error ? error.message : "Unable to prepare the linked payment form."
				)
			})
	}, [linkedReportParam, linkedReportQuery.data, prefillMutation])

	function createManualForm() {
		preparationRequest.current += 1
		attemptedLinkedReport.current = linkedReportParam
		const initial = createBlankBir0605Form()
		setForm(initial)
		setEditingId(null)
		setLinkedReportId(null)
		setPreview(BIR_0605_TEMPLATE_URL)
		setPreviewError(null)
		setOpen(true)
		void companyHeader.prefill(initial, setForm)
	}

	function editForm(record: PaymentRecord) {
		preparationRequest.current += 1
		attemptedLinkedReport.current = linkedReportParam
		setForm(structuredClone(record.data))
		setEditingId(record.id)
		setLinkedReportId(record.reportRunId)
		setPreview(BIR_0605_TEMPLATE_URL)
		setPreviewError(null)
		setOpen(true)
	}

	async function save() {
		if (isSaving) return
		if (editingId && (!editingRecord || !["draft", "generated"].includes(editingRecord.status))) {
			toast.error("This saved payment form is read-only or unavailable.")
			return
		}
		if (Object.keys(validateBir0605Form(form)).length) {
			toast.error("Correct the highlighted Form 0605 fields before saving.", {
				position: "top-center",
			})
			return
		}
		const data = structuredClone(form)
		const source = linkedReportId
			? (editingRecord ??
				(linkedReportQuery.data?.id === linkedReportId ? linkedReportQuery.data : null))
			: null
		if (linkedReportId && (!source?.periodStart || !source.periodEnd)) {
			toast.error("Reload the linked return before saving this payment form.")
			return
		}
		const formNo =
			editingRecord?.formNo ??
			(linkedReportId
				? `BIR-0605-RETURN-${linkedReportId}`
				: `BIR-0605-${currentYear(form)}-${Date.now().toString(36).toUpperCase()}`)
		const saved = await persistDraft({
			id: editingRecord?.id,
			reportRunId: linkedReportId ?? undefined,
			formNumber: formNo,
			filingYear: currentYear(form),
			periodStart: source?.periodStart ?? (form.returnPeriod || undefined),
			periodEnd: source?.periodEnd ?? (form.returnPeriod || undefined),
			branchId: source?.branchId ?? undefined,
			formData: data as unknown as Record<string, unknown>,
			templatePath: BIR_0605_TEMPLATE_URL,
		})
		if (!saved) return
		setEditingId(saved.id)
		await recordsQuery.refetch()
		toast.success(
			linkedReportId
				? "Report-linked Form 0605 draft saved."
				: "Manual Form 0605 payment draft saved."
		)
		setOpen(false)
	}

	async function download() {
		if (Object.keys(validateBir0605Form(form)).length) {
			toast.error("Correct the highlighted Form 0605 fields before downloading.", {
				position: "top-center",
			})
			return
		}
		setGenerating(true)
		try {
			if (!(await sourceGuard.verify())) return
			const bytes = await buildFilledBir0605(form, template ?? undefined)
			const url = URL.createObjectURL(pdfBlobFromBytes(bytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-0605-${form.tin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			URL.revokeObjectURL(url)
			toast.success("Filled BIR Form 0605 downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill the BIR form.")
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
				<div className="flex flex-wrap gap-2">
					<Button type="button" variant="outline" onClick={createManualForm}>
						Manual 0605 payment
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				{recordsQuery.isError ? (
					<div role="alert" className="text-destructive rounded-lg border p-4 text-sm">
						Unable to load saved payment forms.{" "}
						<Button type="button" variant="outline" onClick={() => void recordsQuery.refetch()}>
							Retry
						</Button>
					</div>
				) : null}
				{linkedReportParam && linkedReportQuery.isError && (
					<div role="alert" className="text-destructive rounded-lg border p-4 text-sm">
						Unable to load the linked return.{" "}
						<Button variant="outline" onClick={() => void linkedReportQuery.refetch()}>
							Retry
						</Button>
					</div>
				)}

				<div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]">
					<div className="space-y-1.5">
						<Label htmlFor="payment-form-search">Search</Label>
						<Input
							id="payment-form-search"
							value={search}
							onChange={event => setSearch(event.target.value)}
							placeholder="Search 0605 records"
						/>
					</div>
					<div className="space-y-1.5">
						<Label>Status</Label>
						<Select value={status} onValueChange={value => setStatus(value ?? "all")}>
							<SelectTrigger className="w-full" aria-label="Filter by status">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="all">All statuses</SelectItem>
								{["draft", "generated", "reviewed", "finalized", "submitted", "voided"].map(
									value => (
										<SelectItem key={value} value={value}>
											{value === "submitted"
												? "Filed"
												: value.charAt(0).toUpperCase() + value.slice(1)}
										</SelectItem>
									)
								)}
							</SelectContent>
						</Select>
					</div>
				</div>
				{recordsQuery.isLoading ? (
					<span role="status" className="sr-only">
						Loading saved payment forms…
					</span>
				) : null}
				<Card className="gap-0 overflow-hidden rounded-lg py-0 shadow-none">
					<CardContent className="p-0">
						<RecordTableViewport className="overflow-x-auto">
							<table
								className="w-full min-w-[840px] text-sm"
								aria-label="Form 0605 payment records"
							>
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form no.</th>
										<th className="px-4 py-3 font-semibold">Source</th>
										<th className="px-4 py-3 font-semibold">Taxpayer</th>
										<th className="px-4 py-3 font-semibold">ATC / Tax Type</th>
										<th className="px-4 py-3 text-right font-semibold">Amount payable</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{recordsQuery.isLoading ? <TableSkeletonRows columnCount={7} /> : null}
									{filtered.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 font-medium">{record.formNo}</td>
											<td className="px-4 py-4">
												{record.reportRunId ? (
													<Badge variant="outline">Return #{record.reportRunId}</Badge>
												) : (
													<span className="text-muted-foreground">Manual payment</span>
												)}
											</td>
											<td className="px-4 py-4">
												{record.data.taxpayerName || "—"}
												<div className="text-muted-foreground text-xs">
													{record.data.tin || "No TIN"}
												</div>
											</td>
											<td className="px-4 py-4">
												{record.data.atc || "—"}
												<div className="text-muted-foreground text-xs">
													{record.data.taxTypeCode || "—"}
												</div>
											</td>
											<td className="px-4 py-4 text-right tabular-nums">
												PHP {formatMoney(calculateTotalAmount(record.data))}
											</td>
											<td className="px-4 py-4">
												<Badge variant={record.status === "draft" ? "secondary" : "outline"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right">
												<Button
													type="button"
													variant="outline"
													size="sm"
													onClick={() => editForm(record)}
												>
													Open form
												</Button>
											</td>
										</tr>
									))}
									{!recordsQuery.isLoading && !recordsQuery.isError && filtered.length === 0 ? (
										<tr>
											<td colSpan={7} className="text-muted-foreground h-32 text-center">
												{records.length
													? "No payment forms match these filters."
													: "No Form 0605 records yet."}
											</td>
										</tr>
									) : null}
								</tbody>
							</table>
						</RecordTableViewport>
					</CardContent>
				</Card>
			</div>
			<Bir0605FormModal
				open={open}
				editing={Boolean(editingId)}
				form={form}
				onFormChange={setForm}
				onOpenChange={value => {
					if (!value) {
						preparationRequest.current += 1
						companyHeader.cancel()
					}
					setOpen(value)
				}}
				onSave={() => void save()}
				onDownload={() => void download()}
				isGenerating={generating}
				isSaving={isSaving}
				readOnly={Boolean(editingRecord && !["draft", "generated"].includes(editingRecord.status))}
				previewSource={preview}
				downloadDisabled={!sourceGuard.ready}
				previewError={sourceGuard.reason ?? previewError}
				isReportLinked={Boolean(linkedReportId)}
			/>
		</PsmsModulePage>
	)
}
