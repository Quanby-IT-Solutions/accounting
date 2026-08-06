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

import { Bir2550QFormModal } from "./2550q-form-modal"
import {
	calculateBir2550Q,
	createBlankBir2550QForm,
	formatMoney,
	quarterLabel,
	validateBir2550QForm,
	type Bir2550QFormData,
} from "./2550q-model"
import {
	BIR_2550Q_TEMPLATE_URL,
	buildFilledBir2550Q,
	pdf2550QBlobFromBytes,
	pdf2550QDataUrlFromBytes,
} from "./2550q-pdf"

type Record = {
	id: string
	formNo: string
	data: Bir2550QFormData
	status: "Draft" | "Ready for Filing"
}

export function Bir2550QWorkspace() {
	const meta = getBirFormCatalogEntry("2550q")
	const { persistDraft, prefillMutation, persistedRecords } = useBirFormWorkspace("2550Q")
	const [form, setForm] = useState(() => createBlankBir2550QForm())
	const [records, setRecords] = useState<Record[]>([
		{
			id: "bir-2550q-2027-q1-0001",
			formNo: "BIR-2550Q-2027-Q1-0001",
			data: createBlankBir2550QForm(),
			status: "Draft",
		},
	])
	const [search, setSearch] = useState("")
	const [status, setStatus] = useState<"all" | Record["status"]>("all")
	const [open, setOpen] = useState(false)
	const [editingId, setEditingId] = useState<string | null>(null)
	const [generating, setGenerating] = useState(false)
	const [template, setTemplate] = useState<ArrayBuffer | null>(null)
	const [preview, setPreview] = useState(BIR_2550Q_TEMPLATE_URL)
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
		const timer = window.setTimeout(() => {
			void buildFilledBir2550Q(form, template)
				.then(bytes => {
					if (active) {
						setPreview(pdf2550QDataUrlFromBytes(bytes))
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

	function createForm() {
		const blank = createBlankBir2550QForm()
		setForm(blank)
		setEditingId(null)
		setPreview(BIR_2550Q_TEMPLATE_URL)
		setOpen(true)
		void prefillMutation
			.mutateAsync({ formType: "2550Q", periodStart: blank.periodFrom, periodEnd: blank.periodTo })
			.then(result => {
				if (result.supported) setForm(current => ({ ...current, ...result.formData }))
			})
			.catch(() => undefined)
	}

	function editForm(record: Record) {
		setForm(structuredClone(record.data))
		setEditingId(record.id)
		setPreview(BIR_2550Q_TEMPLATE_URL)
		setOpen(true)
	}

	function save() {
		if (Object.keys(validateBir2550QForm(form)).length) {
			toast.error("Correct the highlighted 2550Q fields before saving.")
			return
		}
		const data = structuredClone(form)
		const quarter = ["first", "second", "third", "fourth"].indexOf(form.quarter) + 1
		const formNo = editingId
			? (records.find(record => record.id === editingId)?.formNo ?? editingId.toUpperCase())
			: `BIR-2550Q-${form.yearEndedYear}-Q${quarter}-${String(records.length + 1).padStart(4, "0")}`
		if (editingId) {
			setRecords(current =>
				current.map(record =>
					record.id === editingId ? { ...record, data, status: "Draft" } : record
				)
			)
			toast.success("BIR Form 2550Q draft updated.")
		} else {
			setRecords(current => [
				...current,
				{ id: formNo.toLowerCase(), formNo, data, status: "Draft" },
			])
			toast.success("BIR Form 2550Q draft saved.")
		}
		void persistDraft({
			formNumber: formNo,
			filingYear: Number(form.yearEndedYear),
			periodStart: form.periodFrom,
			periodEnd: form.periodTo,
			formData: data as unknown as { [key: string]: unknown },
			templatePath: BIR_2550Q_TEMPLATE_URL,
		})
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
	const ready = records.filter(record => record.status === "Ready for Filing").length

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
					<Badge variant="outline">{persistedRecords.length} persisted</Badge>
					<Button type="button" onClick={createForm}>
						Create BIR Form 2550Q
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
								<SelectTrigger aria-label="Filter by status">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">All statuses</SelectItem>
									<SelectItem value="Draft">Draft</SelectItem>
									<SelectItem value="Ready for Filing">Ready for Filing</SelectItem>
								</SelectContent>
							</Select>
						</div>
					</div>
				</div>

				<Card className="overflow-hidden">
					<CardHeader className="border-b">
						<CardTitle>BIR Form No. 2550Q - Quarterly VAT Return Records</CardTitle>
						<CardDescription>
							Quarterly VAT returns, tax computations, credits, and supporting schedules.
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
											"Net VAT",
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
										const calculated = calculateBir2550Q(record.data)
										return (
											<tr key={record.id} className="border-b last:border-b-0">
												<td className="px-4 py-3 font-medium">{record.formNo}</td>
												<td className="px-4 py-3">{record.data.taxpayerName}</td>
												<td className="px-4 py-3 tabular-nums">{record.data.taxpayerTin}</td>
												<td className="px-4 py-3">{quarterLabel(record.data.quarter)}</td>
												<td className="px-4 py-3 text-right tabular-nums">
													{formatMoney(calculated.netVatPayable)}
												</td>
												<td className="px-4 py-3 text-right tabular-nums">
													{formatMoney(calculated.totalAmountPayable)}
												</td>
												<td className="px-4 py-3">
													<Badge
														variant={record.status === "Ready for Filing" ? "default" : "outline"}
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

			<Bir2550QFormModal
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
