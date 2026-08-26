"use client"

import { useEffect, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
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
import { getBirFormCatalogEntry } from "@/features/accounting-fmis/bir-form-catalog"
import { useBirFormWorkspace } from "@/features/bir-compliance/api/use-bir-form-workspace"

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
	return Number(form.yearEndedYear) || new Date().getFullYear()
}

export function Bir0605Workspace() {
	const meta = getBirFormCatalogEntry("0605")
	const searchParams = useSearchParams()
	const linkedReportParam = Number(searchParams.get("reportRunId")) || null
	const { persistDraft, prefillMutation, persistedRecords, recordsQuery, isSaving } =
		useBirFormWorkspace("0605")
	const [form, setForm] = useState<Bir0605FormData>(() => createBlankBir0605Form())
	const [open, setOpen] = useState(false)
	const [editingId, setEditingId] = useState<number | null>(null)
	const [linkedReportId, setLinkedReportId] = useState<number | null>(null)
	const [generating, setGenerating] = useState(false)
	const [template, setTemplate] = useState<ArrayBuffer | null>(null)
	const [preview, setPreview] = useState(BIR_0605_TEMPLATE_URL)
	const [previewError, setPreviewError] = useState<string | null>(null)
	const attemptedLinkedReport = useRef<number | null>(null)

	const records: PaymentRecord[] = persistedRecords.map(record => ({
		id: record.id,
		formNo: record.formNumber,
		data: asBir0605FormData(record.formData),
		status: record.status,
		reportRunId: record.reportRunId,
	}))
	const editingRecord = editingId ? records.find(record => record.id === editingId) : undefined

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
	}, [form, open, template])

	useEffect(() => {
		if (!linkedReportParam || attemptedLinkedReport.current === linkedReportParam) return
		attemptedLinkedReport.current = linkedReportParam
		setEditingId(null)
		setLinkedReportId(linkedReportParam)
		setOpen(true)
		void prefillMutation
			.mutateAsync({
				formType: "0605",
				reportRunId: linkedReportParam,
				periodStart: new Date().toISOString().slice(0, 10),
				periodEnd: new Date().toISOString().slice(0, 10),
			})
			.then(result => {
				if (!result.supported)
					throw new Error(result.reason ?? "Unable to prepare the linked payment form.")
				setForm(asBir0605FormData(result.formData))
			})
			.catch(error => {
				setOpen(false)
				setLinkedReportId(null)
				toast.error(
					error instanceof Error ? error.message : "Unable to prepare the linked payment form."
				)
			})
	}, [linkedReportParam, prefillMutation])

	function createManualForm() {
		setForm(createBlankBir0605Form())
		setEditingId(null)
		setLinkedReportId(null)
		setPreview(BIR_0605_TEMPLATE_URL)
		setPreviewError(null)
		setOpen(true)
	}

	function editForm(record: PaymentRecord) {
		setForm(structuredClone(record.data))
		setEditingId(record.id)
		setLinkedReportId(record.reportRunId)
		setPreview(BIR_0605_TEMPLATE_URL)
		setPreviewError(null)
		setOpen(true)
	}

	async function save() {
		if (Object.keys(validateBir0605Form(form)).length) {
			toast.error("Correct the highlighted Form 0605 fields before saving.")
			return
		}
		const data = structuredClone(form)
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
			periodStart: form.returnPeriod || undefined,
			periodEnd: form.returnPeriod || undefined,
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
			toast.error("Correct the highlighted Form 0605 fields before downloading.")
			return
		}
		setGenerating(true)
		try {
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

	return (
		<PsmsModulePage
			title={meta.title}
			description="Create an automatic payment form from a finalized 2550Q/2551Q return, or a separate manual payment for another valid purpose."
			breadcrumbs={[
				{ label: "Dashboard", href: "/dashboard" },
				{ label: "Quanby POS + Accounting", href: "/accounting" },
				{ label: "BIR Forms", href: "/accounting/bir-forms" },
				{ label: meta.formNo },
			]}
			headerChildren={
				<div className="flex flex-wrap gap-2">
					<Badge>Report-linked when applicable</Badge>
					<Button type="button" variant="outline" onClick={createManualForm}>
						Manual 0605 payment
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				<div className="grid gap-3 sm:grid-cols-3">
					<Card>
						<CardHeader className="pb-2">
							<CardDescription>Payment forms</CardDescription>
							<CardTitle>{records.length}</CardTitle>
						</CardHeader>
					</Card>
					<Card>
						<CardHeader className="pb-2">
							<CardDescription>Report-linked</CardDescription>
							<CardTitle>{records.filter(record => record.reportRunId).length}</CardTitle>
						</CardHeader>
					</Card>
					<Card>
						<CardHeader className="pb-2">
							<CardDescription>Manual payments</CardDescription>
							<CardTitle>{records.filter(record => !record.reportRunId).length}</CardTitle>
						</CardHeader>
					</Card>
				</div>
				<Card className="overflow-hidden">
					<CardHeader className="border-b">
						<CardTitle>Form 0605 payment records</CardTitle>
						<CardDescription>
							Return-linked values are protected. Payment evidence, penalties, and filing
							confirmation remain editable.
						</CardDescription>
					</CardHeader>
					<CardContent className="p-0">
						<div className="overflow-x-auto">
							<table className="w-full min-w-[940px] text-sm">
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
									{records.map(record => (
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
									{records.length === 0 ? (
										<tr>
											<td colSpan={7} className="text-muted-foreground h-32 text-center">
												No Form 0605 records yet. Finalize a VAT or percentage-tax return to create
												its linked payment form.
											</td>
										</tr>
									) : null}
								</tbody>
							</table>
						</div>
					</CardContent>
				</Card>
			</div>
			<Bir0605FormModal
				open={open}
				editing={Boolean(editingId)}
				form={form}
				onFormChange={setForm}
				onOpenChange={setOpen}
				onSave={() => void save()}
				onDownload={() => void download()}
				isGenerating={generating || isSaving}
				previewSource={preview}
				previewError={previewError}
				isReportLinked={Boolean(linkedReportId)}
			/>
		</PsmsModulePage>
	)
}
