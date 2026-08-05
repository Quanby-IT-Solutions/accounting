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

import { Bir1702ExFormModal } from "./1702-ex-form-modal"
import {
	calculateTotalAmountPayable,
	createBlankBir1702ExForm,
	formatWhole,
	validateBir1702ExForm,
	yearLabel,
	type Bir1702ExFormData,
} from "./1702-ex-model"
import {
	BIR_1702_EX_TEMPLATE_URL,
	buildFilledBir1702Ex,
	pdf1702ExBlobFromBytes,
	pdf1702ExDataUrlFromBytes,
} from "./1702-ex-pdf"

type Bir1702ExRecord = {
	id: string
	formNo: string
	data: Bir1702ExFormData
	status: "Draft" | "Ready for Filing"
}

export function Bir1702ExWorkspace() {
	const formMeta = getBirFormCatalogEntry("1702-ex")
	const { persistDraft } = useBirFormWorkspace("1702-EX")
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<"all" | Bir1702ExRecord["status"]>("all")
	const [form, setForm] = useState<Bir1702ExFormData>(() => createBlankBir1702ExForm())
	const [records, setRecords] = useState<Bir1702ExRecord[]>([
		{
			id: "bir-1702-ex-2027-0001",
			formNo: "BIR-1702-EX-2027-0001",
			data: createBlankBir1702ExForm(),
			status: "Draft",
		},
	])
	const [isOpen, setIsOpen] = useState(false)
	const [editingRecordId, setEditingRecordId] = useState<string | null>(null)
	const [isGenerating, setIsGenerating] = useState(false)
	const [templateBytes, setTemplateBytes] = useState<ArrayBuffer | null>(null)
	const [previewSource, setPreviewSource] = useState(BIR_1702_EX_TEMPLATE_URL)
	const [previewError, setPreviewError] = useState<string | null>(null)

	useEffect(() => {
		let active = true
		void fetch(BIR_1702_EX_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) throw new Error("The BIR Form 1702-EX template could not be loaded.")
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplateBytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreviewError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [])

	useEffect(() => {
		if (!isOpen || !templateBytes) return
		let active = true
		const timeout = window.setTimeout(() => {
			setPreviewError(null)
			void buildFilledBir1702Ex(form, templateBytes)
				.then(pdfBytes => {
					if (active) setPreviewSource(pdf1702ExDataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreviewError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)
		return () => {
			active = false
			window.clearTimeout(timeout)
		}
	}, [form, isOpen, templateBytes])

	function openCreateForm() {
		setForm(createBlankBir1702ExForm())
		setEditingRecordId(null)
		setPreviewSource(BIR_1702_EX_TEMPLATE_URL)
		setPreviewError(null)
		setIsOpen(true)
	}

	function openEditForm(record: Bir1702ExRecord) {
		setForm(structuredClone(record.data))
		setEditingRecordId(record.id)
		setPreviewSource(BIR_1702_EX_TEMPLATE_URL)
		setPreviewError(null)
		setIsOpen(true)
	}

	function closeForm(open: boolean) {
		setIsOpen(open)
		if (!open) {
			setPreviewSource(BIR_1702_EX_TEMPLATE_URL)
			setPreviewError(null)
		}
	}

	function saveRecord() {
		if (Object.keys(validateBir1702ExForm(form)).length) {
			toast.error("Correct the highlighted 1702-EX fields before saving.")
			return
		}
		const data = structuredClone(form)
		const formNo = editingRecordId
			? (records.find(record => record.id === editingRecordId)?.formNo ??
				editingRecordId.toUpperCase())
			: `BIR-1702-EX-${form.yearEndedYear}-${String(records.length + 1).padStart(4, "0")}`
		if (editingRecordId) {
			setRecords(current =>
				current.map(record =>
					record.id === editingRecordId ? { ...record, data, status: "Draft" } : record
				)
			)
			toast.success("BIR Form 1702-EX draft updated.")
		} else {
			setRecords(current => [
				...current,
				{ id: formNo.toLowerCase(), formNo, data, status: "Draft" },
			])
			toast.success("BIR Form 1702-EX draft saved.")
		}
		void persistDraft({
			formNumber: formNo,
			filingYear: Number(form.yearEndedYear),
			formData: data as unknown as Record<string, unknown>,
			templatePath: BIR_1702_EX_TEMPLATE_URL,
		})
		setIsOpen(false)
	}

	async function downloadFilledPdf() {
		if (Object.keys(validateBir1702ExForm(form)).length) {
			toast.error("Correct the highlighted 1702-EX fields before downloading.")
			return
		}
		setIsGenerating(true)
		try {
			const pdfBytes = await buildFilledBir1702Ex(form, templateBytes ?? undefined)
			const url = URL.createObjectURL(pdf1702ExBlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1702-ex-${form.taxpayerTin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			URL.revokeObjectURL(url)
			toast.success("Filled BIR Form 1702-EX downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1702-EX.")
		} finally {
			setIsGenerating(false)
		}
	}

	const normalizedSearch = search.trim().toLowerCase()
	const filteredRecords = records.filter(record => {
		if (statusFilter !== "all" && record.status !== statusFilter) return false
		if (!normalizedSearch) return true
		return `${record.formNo} ${JSON.stringify(record.data)}`
			.toLowerCase()
			.includes(normalizedSearch)
	})
	const readyCount = records.filter(record => record.status === "Ready for Filing").length

	return (
		<PsmsModulePage
			title={formMeta.title}
			description={formMeta.description}
			breadcrumbs={[
				{ label: "Dashboard", href: "/dashboard" },
				{ label: "Quanby POS + Accounting", href: "/accounting" },
				{ label: "BIR Forms", href: "/accounting/bir-forms" },
				{ label: formMeta.formNo },
			]}
			headerChildren={
				<div className="flex flex-wrap items-center justify-end gap-2">
					<Badge variant="default">3-page PDF template</Badge>
					<Badge variant="outline">{records.length} records</Badge>
					<Button type="button" onClick={openCreateForm}>
						Create BIR Form 1702-EX
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
					<div className="bg-card rounded-lg border p-4">
						<div className="text-muted-foreground text-xs font-medium">Total Records</div>
						<div className="mt-1 text-xl font-semibold">{records.length}</div>
					</div>
					<div className="bg-card rounded-lg border p-4">
						<div className="text-muted-foreground text-xs font-medium">Ready for Filing</div>
						<div className="mt-1 text-xl font-semibold">{readyCount}</div>
					</div>
					<div className="bg-card rounded-lg border p-4">
						<div className="text-muted-foreground text-xs font-medium">Drafts</div>
						<div className="mt-1 text-xl font-semibold">{records.length - readyCount}</div>
					</div>
					<div className="bg-card rounded-lg border p-4">
						<div className="text-muted-foreground text-xs font-medium">Template Revision</div>
						<div className="mt-1 text-xl font-semibold">{formMeta.revision}</div>
					</div>
				</div>

				<div className="bg-card rounded-lg border">
					<div className="border-b p-4">
						<div className="mb-3">
							<div className="text-sm font-semibold">{formMeta.shortTitle} Records</div>
							<div className="text-muted-foreground text-xs">
								Search by form number, taxpayer, TIN, or entered data.
							</div>
						</div>
						<div className="grid gap-4 sm:grid-cols-[1fr_220px]">
							<div className="space-y-1.5">
								<Label htmlFor="1702-ex-record-search">Search</Label>
								<Input
									id="1702-ex-record-search"
									value={search}
									onChange={event => setSearch(event.target.value)}
									placeholder="Search 1702-EX records"
								/>
							</div>
							<div className="space-y-1.5">
								<Label>Status</Label>
								<Select
									value={statusFilter}
									onValueChange={value => setStatusFilter(value as typeof statusFilter)}
								>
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
				</div>

				<Card className="overflow-hidden">
					<CardHeader className="border-b">
						<CardTitle>BIR Form No. 1702-EX - Annual Income Tax Return Records</CardTitle>
						<CardDescription>
							Annual income tax returns for corporations, partnerships, and other exempt
							non-individual taxpayers.
						</CardDescription>
					</CardHeader>
					<CardContent className="p-0">
						<div className="overflow-x-auto">
							<table className="w-full min-w-[980px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>
										<th className="px-4 py-3 font-semibold">Form</th>
										<th className="px-4 py-3 font-semibold">Taxpayer</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Year Ended</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Payable</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{filteredRecords.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>
											<td className="px-4 py-4 align-top">
												<div className="font-medium">BIR Form No. 1702-EX</div>
												<div className="text-muted-foreground text-xs">
													Annual Income Tax Return
												</div>
											</td>
											<td className="px-4 py-4 align-top">{record.data.registeredName}</td>
											<td className="px-4 py-4 align-top">{record.data.taxpayerTin}</td>
											<td className="px-4 py-4 align-top">{yearLabel(record.data)}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {formatWhole(calculateTotalAmountPayable(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<Button
													type="button"
													variant="outline"
													size="sm"
													onClick={() => openEditForm(record)}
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

			<Bir1702ExFormModal
				open={isOpen}
				editing={Boolean(editingRecordId)}
				form={form}
				onFormChange={setForm}
				onOpenChange={closeForm}
				onSave={saveRecord}
				onDownload={() => void downloadFilledPdf()}
				isGenerating={isGenerating}
				previewSource={previewSource}
				previewError={previewError}
			/>
		</PsmsModulePage>
	)
}
