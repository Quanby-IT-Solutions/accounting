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

import { Bir1702RtFormModal } from "./1702-rt-form-modal"
import {
	calculateTotalAmountPayable,
	createBlankBir1702RtForm,
	formatWhole,
	validateBir1702RtForm,
	yearLabel,
	type Bir1702RtFormData,
} from "./1702-rt-model"
import {
	BIR_1702_RT_TEMPLATE_URL,
	buildFilledBir1702Rt,
	pdf1702RtBlobFromBytes,
	pdf1702RtDataUrlFromBytes,
} from "./1702-rt-pdf"

type Record = {
	id: string
	formNo: string
	data: Bir1702RtFormData
	status: "Draft" | "Ready for Filing"
}

export function Bir1702RtWorkspace() {
	const meta = getBirFormCatalogEntry("1702-rt")
	const { persistDraft } = useBirFormWorkspace("1702-RT")
	const [form, setForm] = useState(() => createBlankBir1702RtForm())
	const [records, setRecords] = useState<Record[]>([
		{
			id: "bir-1702-rt-2027-0001",
			formNo: "BIR-1702-RT-2027-0001",
			data: createBlankBir1702RtForm(),
			status: "Draft",
		},
	])
	const [search, setSearch] = useState("")
	const [status, setStatus] = useState<"all" | Record["status"]>("all")
	const [open, setOpen] = useState(false)
	const [editingId, setEditingId] = useState<string | null>(null)
	const [generating, setGenerating] = useState(false)
	const [template, setTemplate] = useState<ArrayBuffer | null>(null)
	const [preview, setPreview] = useState(BIR_1702_RT_TEMPLATE_URL)
	const [previewError, setPreviewError] = useState<string | null>(null)

	useEffect(() => {
		let active = true
		void fetch(BIR_1702_RT_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) throw new Error("The BIR Form 1702-RT template could not be loaded.")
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
			void buildFilledBir1702Rt(form, template)
				.then(bytes => {
					if (active) {
						setPreview(pdf1702RtDataUrlFromBytes(bytes))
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
		setForm(createBlankBir1702RtForm())
		setEditingId(null)
		setPreview(BIR_1702_RT_TEMPLATE_URL)
		setOpen(true)
	}

	function editForm(record: Record) {
		setForm(structuredClone(record.data))
		setEditingId(record.id)
		setPreview(BIR_1702_RT_TEMPLATE_URL)
		setOpen(true)
	}

	function save() {
		if (Object.keys(validateBir1702RtForm(form)).length) {
			toast.error("Correct the highlighted 1702-RT fields before saving.")
			return
		}
		const data = structuredClone(form)
		const formNo = editingId
			? (records.find(record => record.id === editingId)?.formNo ?? editingId.toUpperCase())
			: `BIR-1702-RT-${form.yearEndedYear}-${String(records.length + 1).padStart(4, "0")}`
		if (editingId) {
			setRecords(current =>
				current.map(record =>
					record.id === editingId ? { ...record, data, status: "Draft" } : record
				)
			)
			toast.success("BIR Form 1702-RT draft updated.")
		} else {
			setRecords(current => [
				...current,
				{ id: formNo.toLowerCase(), formNo, data, status: "Draft" },
			])
			toast.success("BIR Form 1702-RT draft saved.")
		}
		void persistDraft({
			formNumber: formNo,
			filingYear: Number(form.yearEndedYear),
			formData: data as unknown as { [key: string]: unknown },
			templatePath: BIR_1702_RT_TEMPLATE_URL,
		})
		setOpen(false)
	}

	async function download() {
		if (Object.keys(validateBir1702RtForm(form)).length) {
			toast.error("Correct the highlighted 1702-RT fields before downloading.")
			return
		}
		setGenerating(true)
		try {
			const bytes = await buildFilledBir1702Rt(form, template ?? undefined)
			const url = URL.createObjectURL(pdf1702RtBlobFromBytes(bytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1702-rt-${form.taxpayerTin}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			URL.revokeObjectURL(url)
			toast.success("Filled BIR Form 1702-RT downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1702-RT.")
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
						Create BIR Form 1702-RT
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
							<Label htmlFor="rt-search">Search</Label>
							<Input
								id="rt-search"
								value={search}
								onChange={event => setSearch(event.target.value)}
								placeholder="Search 1702-RT records"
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
						<CardTitle>BIR Form No. 1702-RT - Annual Income Tax Return Records</CardTitle>
						<CardDescription>
							Regular-rate corporate annual returns with NOLCO and MCIT schedules.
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
											<td className="px-4 py-4">BIR Form No. 1702-RT</td>
											<td className="px-4 py-4">{record.data.registeredName}</td>
											<td className="px-4 py-4">{record.data.taxpayerTin}</td>
											<td className="px-4 py-4">{yearLabel(record.data)}</td>
											<td className="px-4 py-4 text-right">
												PHP {formatWhole(calculateTotalAmountPayable(record.data))}
											</td>
											<td className="px-4 py-4">
												<Badge variant="secondary">{record.status}</Badge>
											</td>
											<td className="px-4 py-4 text-right">
												<Button
													type="button"
													size="sm"
													variant="outline"
													onClick={() => editForm(record)}
												>
													Open Form
												</Button>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</CardContent>
				</Card>
			</div>
			<Bir1702RtFormModal
				open={open}
				editing={Boolean(editingId)}
				form={form}
				onFormChange={setForm}
				onOpenChange={setOpen}
				onSave={save}
				onDownload={() => void download()}
				isGenerating={generating}
				previewSource={preview}
				previewError={previewError}
			/>
		</PsmsModulePage>
	)
}
