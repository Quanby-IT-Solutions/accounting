"use client"

import { useEffect, useState } from "react"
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
import { useCompanyHeaderPrefill } from "@/features/bir-compliance/api/use-company-header-prefill"
import { useManualBirRecords } from "@/features/bir-compliance/api/use-manual-bir-records"

import { TableSkeletonRows } from "../components/table-skeleton-rows"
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
	status: string
}

export function Bir1702ExWorkspace() {
	const formMeta = getBirFormCatalogEntry("1702-ex")
	const manual = useManualBirRecords("1702-EX", createBlankBir1702ExForm)
	const companyHeader = useCompanyHeaderPrefill("1702-EX")
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<"all" | Bir1702ExRecord["status"]>("all")
	const [form, setForm] = useState<Bir1702ExFormData>(() => createBlankBir1702ExForm())
	const records = manual.records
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
		const initial = createBlankBir1702ExForm()
		setForm(initial)
		setEditingRecordId(null)
		setPreviewSource(BIR_1702_EX_TEMPLATE_URL)
		setPreviewError(null)
		setIsOpen(true)
		void companyHeader.prefill(initial, setForm)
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
			companyHeader.cancel()
			setPreviewSource(BIR_1702_EX_TEMPLATE_URL)
			setPreviewError(null)
		}
	}

	async function saveRecord() {
		const saved = await manual.save({
			id: editingRecordId,
			data: form,
			errors: validateBir1702ExForm(form),
			templatePath: BIR_1702_EX_TEMPLATE_URL,
		})
		if (saved) setIsOpen(false)
	}

	async function downloadFilledPdf() {
		if (Object.keys(validateBir1702ExForm(form)).length) {
			toast.error("Correct the highlighted 1702-EX fields before downloading.", {
				position: "top-center",
			})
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

	return (
		<PsmsModulePage
			title={formMeta.title}
			description=""
			breadcrumbs={[
				{ label: "Dashboard", href: "/dashboard" },
				{ label: "Quanby Computerized Accounting System", href: "/accounting" },
				{ label: "BIR Forms", href: "/accounting/bir-forms" },
				{ label: formMeta.formNo },
			]}
			headerChildren={
				<div className="flex flex-wrap items-center justify-end gap-2">
					<Button
						type="button"
						onClick={openCreateForm}
						disabled={
							manual.recordsQuery.isFetching || manual.recordsQuery.isError || manual.isSaving
						}
					>
						Create BIR Form 1702-EX
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				{manual.recordsQuery.isError && (
					<div
						role="alert"
						className="border-destructive text-destructive rounded-lg border p-4 text-sm"
					>
						Unable to load saved forms.{" "}
						<Button variant="outline" onClick={() => void manual.recordsQuery.refetch()}>
							Retry
						</Button>
					</div>
				)}
				{manual.recordsQuery.isLoading && (
					<span role="status" className="sr-only">
						Loading saved forms…
					</span>
				)}
				<p className="text-muted-foreground text-xs">
					Manual return. Review supporting schedules before filing.
				</p>

				<div className="space-y-3">
					<div className="space-y-3">
						<div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_180px]">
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
										{["Generated", "Reviewed", "Finalized", "Filed", "Voided"].map(value => (
											<SelectItem key={value} value={value}>
												{value}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
						</div>
					</div>
				</div>

				<Card className="gap-0 overflow-hidden rounded-lg py-0 shadow-none">
					<CardContent className="p-0">
						<RecordTableViewport className="overflow-x-auto">
							<table className="w-full min-w-[840px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>

										<th className="px-4 py-3 font-semibold">Taxpayer</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Year Ended</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Payable</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{manual.recordsQuery.isLoading ? <TableSkeletonRows columnCount={7} /> : null}
									{filteredRecords.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>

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
						</RecordTableViewport>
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
				isSaving={manual.isSaving}
				readOnly={!manual.canEdit(editingRecordId)}
				previewSource={previewSource}
				previewError={previewError}
			/>
		</PsmsModulePage>
	)
}
