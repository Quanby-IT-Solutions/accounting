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

import { Bir1702MxFormModal } from "./1702-mx-form-modal"
import {
	calculateTotalAmountPayable,
	createBlankBir1702MxForm,
	formatWhole,
	validateBir1702MxForm,
	yearLabel,
	type Bir1702MxFormData,
} from "./1702-mx-model"
import {
	BIR_1702_MX_TEMPLATE_URL,
	buildFilledBir1702Mx,
	pdf1702MxBlobFromBytes,
	pdf1702MxDataUrlFromBytes,
} from "./1702-mx-pdf"

type Record = {
	id: string
	formNo: string
	data: Bir1702MxFormData
	status: "Draft" | "Ready for Filing"
}

export function Bir1702MxWorkspace() {
	const meta = getBirFormCatalogEntry("1702-mx")
	const { persistDraft } = useBirFormWorkspace("1702-MX")
	const [form, setForm] = useState(() => createBlankBir1702MxForm())
	const [records, setRecords] = useState<Record[]>([
		{
			id: "bir-1702-mx-2027-0001",
			formNo: "BIR-1702-MX-2027-0001",
			data: createBlankBir1702MxForm(),
			status: "Draft",
		},
	])
	const [search, setSearch] = useState("")
	const [status, setStatus] = useState<"all" | Record["status"]>("all")
	const [open, setOpen] = useState(false)
	const [editingId, setEditingId] = useState<string | null>(null)
	const [generating, setGenerating] = useState(false)
	const [template, setTemplate] = useState<ArrayBuffer | null>(null)
	const [preview, setPreview] = useState(BIR_1702_MX_TEMPLATE_URL)
	const [previewError, setPreviewError] = useState<string | null>(null)

	useEffect(() => {
		let active = true
		void fetch(BIR_1702_MX_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) throw new Error("The BIR Form 1702-MX template could not be loaded.")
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
			void buildFilledBir1702Mx(form, template)
				.then(bytes => {
					if (active) {
						setPreview(pdf1702MxDataUrlFromBytes(bytes))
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
		setForm(createBlankBir1702MxForm())
		setEditingId(null)
		setPreview(BIR_1702_MX_TEMPLATE_URL)
		setOpen(true)
	}

	function editForm(record: Record) {
		setForm(structuredClone(record.data))
		setEditingId(record.id)
		setPreview(BIR_1702_MX_TEMPLATE_URL)
		setOpen(true)
	}

	function save() {
		if (Object.keys(validateBir1702MxForm(form)).length) {
			toast.error("Correct the highlighted 1702-MX fields before saving.")
			return
		}
		const data = structuredClone(form)
		const formNo = editingId
			? (records.find(record => record.id === editingId)?.formNo ?? editingId.toUpperCase())
			: `BIR-1702-MX-${form.yearEndedYear}-${String(records.length + 1).padStart(4, "0")}`
		if (editingId) {
			setRecords(current =>
				current.map(record =>
					record.id === editingId ? { ...record, data, status: "Draft" } : record
				)
			)
			toast.success("BIR Form 1702-MX draft updated.")
		} else {
			setRecords(current => [
				...current,
				{ id: formNo.toLowerCase(), formNo, data, status: "Draft" },
			])
			toast.success("BIR Form 1702-MX draft saved.")
		}
		void persistDraft({
			formNumber: formNo,
			filingYear: Number(form.yearEndedYear),
			formData: data as unknown as { [key: string]: unknown },
			templatePath: BIR_1702_MX_TEMPLATE_URL,
		})
		setOpen(false)
	}

	async function download() {
		if (Object.keys(validateBir1702MxForm(form)).length) {
			toast.error("Correct the highlighted 1702-MX fields before downloading.")
			return
		}
		setGenerating(true)
		try {
			const bytes = await buildFilledBir1702Mx(form, template ?? undefined)
			const url = URL.createObjectURL(pdf1702MxBlobFromBytes(bytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1702-mx-${form.taxpayerTin}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			URL.revokeObjectURL(url)
			toast.success("Filled BIR Form 1702-MX downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1702-MX.")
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
					<Badge>4-page PDF template</Badge>
					<Badge variant="outline">{records.length} records</Badge>
					<Button type="button" onClick={createForm}>
						Create BIR Form 1702-MX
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
							<Label htmlFor="mx-search">Search</Label>
							<Input
								id="mx-search"
								value={search}
								onChange={event => setSearch(event.target.value)}
								placeholder="Search 1702-MX records"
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
						<CardTitle>BIR Form No. 1702-MX - Annual Income Tax Return Records</CardTitle>
						<CardDescription>
							Mixed-income corporate returns with exempt, special, and regular tax regimes.
						</CardDescription>
					</CardHeader>
					<CardContent className="p-0">
						<div className="overflow-x-auto">
							<table className="w-full min-w-[980px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										{[
											"Form No.",
											"Form",
											"Taxpayer",
											"TIN",
											"Year Ended",
											"Amount Payable",
											"Status",
											"Actions",
										].map(label => (
											<th key={label} className="px-4 py-3 font-semibold">
												{label}
											</th>
										))}
									</tr>
								</thead>
								<tbody>
									{filtered.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 font-medium">{record.formNo}</td>
											<td className="px-4 py-4">BIR Form No. 1702-MX</td>
											<td className="px-4 py-4">{record.data.registeredName}</td>
											<td className="px-4 py-4">{record.data.taxpayerTin}</td>
											<td className="px-4 py-4">{yearLabel(record.data)}</td>
											<td className="px-4 py-4 text-right">
												PHP {formatWhole(calculateTotalAmountPayable(record.data))}
											</td>
											<td className="px-4 py-4">
												<Badge variant={record.status === "Draft" ? "outline" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4">
												<Button type="button" variant="outline" onClick={() => editForm(record)}>
													Edit
												</Button>
											</td>
										</tr>
									))}
									{filtered.length === 0 ? (
										<tr>
											<td colSpan={8} className="text-muted-foreground px-4 py-10 text-center">
												No 1702-MX records match the current filters.
											</td>
										</tr>
									) : null}
								</tbody>
							</table>
						</div>
					</CardContent>
				</Card>
			</div>

			<Bir1702MxFormModal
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
