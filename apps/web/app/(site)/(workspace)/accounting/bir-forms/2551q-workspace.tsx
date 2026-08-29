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
import { useBirFormWorkspace } from "@/features/bir-compliance/api/use-bir-form-workspace"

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

function quarterPeriod(data: Pick<Bir2551QFormData, "quarter" | "yearEndedYear">) {
	const quarterIndex = ["first", "second", "third", "fourth"].indexOf(data.quarter)
	const year = Number(data.yearEndedYear) || new Date().getFullYear()
	const startMonth = Math.max(quarterIndex, 0) * 3
	const periodStart = new Date(Date.UTC(year, startMonth, 1)).toISOString().slice(0, 10)
	const periodEnd = new Date(Date.UTC(year, startMonth + 3, 0)).toISOString().slice(0, 10)
	return { periodStart, periodEnd }
}

export function Bir2551QWorkspace() {
	const meta = getBirFormCatalogEntry("2551q")
	const { persistDraft, prefillMutation, persistedRecords, recordsQuery } =
		useBirFormWorkspace("2551Q")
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
	const records: Bir2551QRecord[] = persistedRecords.map(record => ({
		id: record.id,
		formNo: record.formNumber,
		data: asBir2551QFormData(record.formData),
		status: record.status,
		reportRunId: record.reportRunId,
	}))
	const editingRecord = editingId ? records.find(record => record.id === editingId) : undefined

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
	}, [])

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
	}, [form, open, template, BIR_2551Q_OVERLAY_REVISION])

	async function createForm() {
		const blank = createBlankBir2551QForm()
		const period = quarterPeriod(blank)
		setForm(blank)
		setEditingId(null)
		setReportRunId(null)
		setPreview(BIR_2551Q_TEMPLATE_URL)
		setOpen(true)
		try {
			const result = await prefillMutation.mutateAsync({
				formType: "2551Q",
				...period,
			})
			if (!result.supported || !result.reportRun) {
				throw new Error(result.reason ?? "Unable to generate the percentage-tax return.")
			}
			setForm(asBir2551QFormData(result.formData))
			setReportRunId(result.reportRun.id)
		} catch (error) {
			setOpen(false)
			toast.error(error instanceof Error ? error.message : "Unable to generate the 2551Q draft.")
		}
	}

	function editForm(record: Bir2551QRecord) {
		setForm(structuredClone(record.data))
		setEditingId(record.id)
		setReportRunId(record.reportRunId)
		setPreview(BIR_2551Q_TEMPLATE_URL)
		setOpen(true)
	}

	async function save() {
		if (Object.keys(validateBir2551QForm(form)).length) {
			toast.error("Correct the highlighted 2551Q fields before saving.")
			return
		}
		const data = structuredClone(form)
		const period = quarterPeriod(form)
		const quarter = ["first", "second", "third", "fourth"].indexOf(form.quarter) + 1
		const formNo = editingRecord
			? editingRecord.formNo
			: `BIR-2551Q-${form.yearEndedYear}-Q${quarter}-${String(records.length + 1).padStart(4, "0")}`
		const saved = await persistDraft({
			id: editingRecord?.id,
			reportRunId: reportRunId ?? undefined,
			formNumber: formNo,
			filingYear: Number(form.yearEndedYear),
			...period,
			formData: data as unknown as { [key: string]: unknown },
			templatePath: BIR_2551Q_TEMPLATE_URL,
		})
		if (!saved) return
		setEditingId(saved.id)
		await recordsQuery.refetch()
		toast.success(editingRecord ? "BIR Form 2551Q draft updated." : "BIR Form 2551Q draft saved.")
		setOpen(false)
	}

	async function download() {
		if (Object.keys(validateBir2551QForm(form)).length) {
			toast.error("Correct the highlighted 2551Q fields before downloading.")
			return
		}
		setGenerating(true)
		try {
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
	const ready = records.filter(record => ["finalized", "submitted"].includes(record.status)).length
	const isEligible = taxRegime === "non_vat"
	const setupRequired = taxRegime === "unconfigured"

	if (taxRegime !== "loading" && !isEligible) {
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
			>
				<div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
					<strong>
						{setupRequired
							? "Business tax registration is not configured."
							: "2551Q is unavailable for this company."}
					</strong>{" "}
					{setupRequired
						? "Configure the company as Non-VAT to prepare a quarterly percentage-tax return."
						: "This company is VAT registered. Use BIR Form 2550Q for its quarterly VAT return."}{" "}
					<a
						className="underline underline-offset-2"
						href={setupRequired ? "/accounting/company-profile" : "/accounting/bir-forms/2550q"}
					>
						{setupRequired ? "Open Company Profile" : "Open 2550Q"}
					</a>
				</div>
			</PsmsModulePage>
		)
	}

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
					<Badge>2-page PDF template</Badge>
					<Badge variant="outline">{records.length} records</Badge>
					<Badge variant="outline">Persisted records</Badge>
					<Button type="button" onClick={() => void createForm()}>
						Create BIR Form 2551Q
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
					{[
						["Total Records", records.length],
						["Ready for Filing", ready],
						["Drafts", records.length - ready],
						["Template Revision", meta.revision],
					].map(([label, value]) => (
						<div key={label} className="bg-card rounded-lg border p-4">
							<div className="text-muted-foreground text-xs font-medium">{label}</div>
							<div className="mt-1 text-xl font-semibold">{value}</div>
						</div>
					))}
				</div>

				<div className="bg-card rounded-lg border p-4">
					<div className="mb-3 text-sm font-semibold">{meta.shortTitle} Records</div>
					<div className="grid gap-3 sm:grid-cols-[1fr_220px]">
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

				<Card className="overflow-hidden">
					<CardHeader className="border-b">
						<CardTitle>BIR Form No. 2551Q - Quarterly Percentage Tax Return Records</CardTitle>
						<CardDescription>
							Quarterly percentage tax returns, tax credits, penalties, payments, and Schedule 1
							computations.
						</CardDescription>
					</CardHeader>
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
						</div>
					</CardContent>
				</Card>
			</div>

			<Bir2551QFormModal
				open={open}
				editing={Boolean(editingId)}
				form={form}
				onFormChange={setForm}
				onOpenChange={setOpen}
				onSave={save}
				onDownload={download}
				isGenerating={generating}
				previewSource={preview}
				previewError={previewError}
			/>
		</PsmsModulePage>
	)
}
