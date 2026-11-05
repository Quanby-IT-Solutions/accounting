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
import { Bir2000DstFormModal } from "./2000-dst-form-modal"
import {
	calculateBir2000Dst,
	createBlankBir2000DstForm,
	formatMoney,
	monthLabel,
	validateBir2000DstForm,
	type Bir2000DstFormData,
} from "./2000-dst-model"
import {
	BIR_2000_DST_TEMPLATE_URL,
	buildFilledBir2000Dst,
	pdf2000DstBlobFromBytes,
	pdf2000DstDataUrlFromBytes,
} from "./2000-dst-pdf"

type Record = {
	id: string
	formNo: string
	data: Bir2000DstFormData
	status: string
}

export function Bir2000DstWorkspace() {
	const meta = getBirFormCatalogEntry("2000-dst")
	const manual = useManualBirRecords("2000-DST", createBlankBir2000DstForm)
	const companyHeader = useCompanyHeaderPrefill("2000-DST")
	const [form, setForm] = useState(() => createBlankBir2000DstForm())
	const records = manual.records
	const [search, setSearch] = useState("")
	const [status, setStatus] = useState<"all" | Record["status"]>("all")
	const [open, setOpen] = useState(false)
	const [editingId, setEditingId] = useState<string | null>(null)
	const [generating, setGenerating] = useState(false)
	const [template, setTemplate] = useState<ArrayBuffer | null>(null)
	const [preview, setPreview] = useState(BIR_2000_DST_TEMPLATE_URL)
	const [previewError, setPreviewError] = useState<string | null>(null)

	useEffect(() => {
		let active = true
		void fetch(BIR_2000_DST_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) throw new Error("The BIR Form 2000-DST template could not be loaded.")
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
			void buildFilledBir2000Dst(form, template)
				.then(bytes => {
					if (active) {
						setPreview(pdf2000DstDataUrlFromBytes(bytes))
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
		const initial = createBlankBir2000DstForm()
		setForm(initial)
		setEditingId(null)
		setPreview(BIR_2000_DST_TEMPLATE_URL)
		setOpen(true)
		void companyHeader.prefill(initial, setForm)
	}

	function editForm(record: Record) {
		setForm(structuredClone(record.data))
		setEditingId(record.id)
		setPreview(BIR_2000_DST_TEMPLATE_URL)
		setOpen(true)
	}

	async function save() {
		const saved = await manual.save({
			id: editingId,
			data: form,
			errors: validateBir2000DstForm(form),
			templatePath: BIR_2000_DST_TEMPLATE_URL,
		})
		if (saved) setOpen(false)
	}

	async function download() {
		if (Object.keys(validateBir2000DstForm(form)).length) {
			toast.error("Correct the highlighted 2000-DST fields before downloading.", {
				position: "top-center",
			})
			return
		}
		setGenerating(true)
		try {
			const bytes = await buildFilledBir2000Dst(form, template ?? undefined)
			const url = URL.createObjectURL(pdf2000DstBlobFromBytes(bytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-2000-dst-${form.taxpayerTin}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			URL.revokeObjectURL(url)
			toast.success("Filled BIR Form 2000-DST downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 2000-DST.")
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
				<div className="flex flex-wrap items-center justify-end gap-2">
					<Button
						type="button"
						onClick={createForm}
						disabled={
							manual.recordsQuery.isFetching || manual.recordsQuery.isError || manual.isSaving
						}
					>
						Create BIR Form 2000-DST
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
					<div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]">
						<div className="space-y-1.5">
							<Label htmlFor="dst-search">Search</Label>
							<Input
								id="dst-search"
								value={search}
								onChange={event => setSearch(event.target.value)}
								placeholder="Search 2000-DST records"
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

				<Card className="gap-0 overflow-hidden rounded-lg py-0 shadow-none">
					<CardContent className="p-0">
						<RecordTableViewport className="overflow-x-auto">
							<table className="w-full min-w-[840px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										{[
											"Form No.",
											"Taxpayer",
											"TIN",
											"Month",
											"Amount Payable",
											"Affixture",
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
									{manual.recordsQuery.isLoading ? <TableSkeletonRows columnCount={8} /> : null}
									{filtered.map(record => (
										<tr key={record.id} className="border-b last:border-b-0">
											<td className="px-4 py-3 font-medium">{record.formNo}</td>
											<td className="px-4 py-3">{record.data.taxpayerName}</td>
											<td className="px-4 py-3 tabular-nums">{record.data.taxpayerTin}</td>
											<td className="px-4 py-3">{monthLabel(record.data.monthOf)}</td>
											<td className="px-4 py-3 text-right tabular-nums">
												{formatMoney(calculateBir2000Dst(record.data).totalAmountPayable)}
											</td>
											<td className="px-4 py-3 uppercase">{record.data.affixtureMode}</td>
											<td className="px-4 py-3">
												<Badge
													variant={
														["Finalized", "Filed"].includes(record.status) ? "default" : "outline"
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
									))}
								</tbody>
							</table>
						</RecordTableViewport>
					</CardContent>
				</Card>
			</div>

			<Bir2000DstFormModal
				open={open}
				editing={Boolean(editingId)}
				form={form}
				onFormChange={setForm}
				onOpenChange={nextOpen => {
					if (!nextOpen) companyHeader.cancel()
					setOpen(nextOpen)
				}}
				onSave={save}
				onDownload={download}
				isGenerating={generating}
				isSaving={manual.isSaving}
				readOnly={!manual.canEdit(editingId)}
				previewSource={preview}
				previewError={previewError}
			/>
		</PsmsModulePage>
	)
}
