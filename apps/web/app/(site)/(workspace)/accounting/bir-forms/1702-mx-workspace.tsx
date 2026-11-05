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
	status: string
}

export function Bir1702MxWorkspace() {
	const meta = getBirFormCatalogEntry("1702-mx")
	const manual = useManualBirRecords("1702-MX", createBlankBir1702MxForm)
	const companyHeader = useCompanyHeaderPrefill("1702-MX")
	const [form, setForm] = useState(() => createBlankBir1702MxForm())
	const records = manual.records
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
		const initial = createBlankBir1702MxForm()
		setForm(initial)
		setEditingId(null)
		setPreview(BIR_1702_MX_TEMPLATE_URL)
		setOpen(true)
		void companyHeader.prefill(initial, setForm)
	}

	function editForm(record: Record) {
		setForm(structuredClone(record.data))
		setEditingId(record.id)
		setPreview(BIR_1702_MX_TEMPLATE_URL)
		setOpen(true)
	}

	async function save() {
		const saved = await manual.save({
			id: editingId,
			data: form,
			errors: validateBir1702MxForm(form),
			templatePath: BIR_1702_MX_TEMPLATE_URL,
		})
		if (saved) setOpen(false)
	}

	async function download() {
		if (Object.keys(validateBir1702MxForm(form)).length) {
			toast.error("Correct the highlighted 1702-MX fields before downloading.", {
				position: "top-center",
			})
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
						Create BIR Form 1702-MX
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
									{manual.recordsQuery.isLoading ? <TableSkeletonRows columnCount={7} /> : null}
									{filtered.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 font-medium">{record.formNo}</td>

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
									{!manual.recordsQuery.isLoading &&
									!manual.recordsQuery.isError &&
									filtered.length === 0 ? (
										<tr>
											<td colSpan={7} className="text-muted-foreground px-4 py-10 text-center">
												No 1702-MX records match the current filters.
											</td>
										</tr>
									) : null}
								</tbody>
							</table>
						</RecordTableViewport>
					</CardContent>
				</Card>
			</div>

			<Bir1702MxFormModal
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
