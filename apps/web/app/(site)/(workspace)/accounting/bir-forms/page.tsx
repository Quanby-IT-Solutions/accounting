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

type BirFormRecord = {
	id: string
	formNo: string
	data: Bir0605FormData
	status: "Draft" | "Ready for Filing"
}

export default function BirFormsPage() {
	const [form, setForm] = useState<Bir0605FormData>(() => createBlankBir0605Form())
	const [records, setRecords] = useState<BirFormRecord[]>([
		{
			id: "bir-0605-2026-0001",
			formNo: "BIR-0605-2026-0001",
			data: createBlankBir0605Form(),
			status: "Draft",
		},
	])
	const [isFormOpen, setIsFormOpen] = useState(false)
	const [editingRecordId, setEditingRecordId] = useState<string | null>(null)
	const [isGenerating, setIsGenerating] = useState(false)
	const [templateBytes, setTemplateBytes] = useState<ArrayBuffer | null>(null)
	const [previewSource, setPreviewSource] = useState(BIR_0605_TEMPLATE_URL)
	const [previewError, setPreviewError] = useState<string | null>(null)

	useEffect(() => {
		let active = true
		void fetch(BIR_0605_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) throw new Error("The BIR Form 0605 template could not be loaded.")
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
		if (!isFormOpen || !templateBytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreviewError(null)
			void buildFilledBir0605(form, templateBytes)
				.then(pdfBytes => {
					if (active) setPreviewSource(pdfDataUrlFromBytes(pdfBytes))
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
			window.clearTimeout(timer)
		}
	}, [form, isFormOpen, templateBytes])

	function openCreateForm() {
		setForm(createBlankBir0605Form())
		setEditingRecordId(null)
		setPreviewSource(BIR_0605_TEMPLATE_URL)
		setPreviewError(null)
		setIsFormOpen(true)
	}

	function openEditForm(record: BirFormRecord) {
		setForm({ ...record.data })
		setEditingRecordId(record.id)
		setPreviewSource(BIR_0605_TEMPLATE_URL)
		setPreviewError(null)
		setIsFormOpen(true)
	}

	function closeForm(open: boolean) {
		setIsFormOpen(open)
		if (!open) {
			setPreviewSource(BIR_0605_TEMPLATE_URL)
			setPreviewError(null)
		}
	}

	function saveRecord() {
		const validationErrors = validateBir0605Form(form)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted form fields before saving.")
			return
		}

		const data = { ...form }
		if (editingRecordId) {
			setRecords(current =>
				current.map(record =>
					record.id === editingRecordId ? { ...record, data, status: "Draft" } : record
				)
			)
			toast.success("BIR Form 0605 draft updated.")
		} else {
			const formNo = `BIR-0605-${new Date().getFullYear()}-${String(records.length + 1).padStart(4, "0")}`
			setRecords(current => [
				{
					id: formNo.toLowerCase(),
					formNo,
					data,
					status: "Draft",
				},
				...current,
			])
			toast.success("BIR Form 0605 draft saved.")
		}
		setIsFormOpen(false)
	}

	async function downloadFilledPdf() {
		const validationErrors = validateBir0605Form(form)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted form fields before downloading.")
			return
		}

		setIsGenerating(true)
		try {
			const pdfBytes = await buildFilledBir0605(form, templateBytes ?? undefined)
			const url = URL.createObjectURL(pdfBlobFromBytes(pdfBytes))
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
			setIsGenerating(false)
		}
	}

	return (
		<PsmsModulePage
			title="BIR Forms"
			description="Fill fixed BIR templates and download completed forms for filing and payment processing."
			breadcrumbs={[
				{ label: "Dashboard", href: "/dashboard" },
				{ label: "Quanby POS + Accounting", href: "/accounting" },
				{ label: "BIR Forms" },
			]}
			headerChildren={
				<div className="flex flex-wrap items-center justify-end gap-2">
					<Badge variant="default">PDF template</Badge>
					<Badge variant="outline">{records.length} records</Badge>
					<Button type="button" onClick={openCreateForm}>
						Create BIR Form
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				<Card className="overflow-hidden">
					<CardHeader className="border-b">
						<CardTitle>BIR Form No. 0605 - Payment Form Records</CardTitle>
						<CardDescription>
							Open a record to fill or edit its data, then export the completed fixed PDF template.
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
									{records.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>
											<td className="px-4 py-4 align-top">
												<div className="font-medium">BIR Form No. 0605</div>
												<div className="text-muted-foreground text-xs">Payment Form</div>
											</td>
											<td className="px-4 py-4 align-top">
												{record.data.taxpayerName || "No taxpayer entered"}
											</td>
											<td className="px-4 py-4 align-top">{record.data.tin || "-"}</td>
											<td className="px-4 py-4 align-top">{yearEndedLabel(record.data) || "-"}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {formatMoney(calculateTotalAmount(record.data))}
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

				<Bir0605FormModal
					open={isFormOpen}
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
			</div>
		</PsmsModulePage>
	)
}
