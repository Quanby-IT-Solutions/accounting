"use client"

import {
	cloneElement,
	useEffect,
	useId,
	useState,
	type FormEvent,
	type ReactElement,
	type ReactNode,
} from "react"
import { Cancel01Icon, CheckmarkCircle02Icon, Eye, RefreshIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { toast } from "sonner"

import { fwtPeriod, fwtTax, type FinalTaxCategory } from "@repo/contracts/bir-0619f"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Card, CardContent } from "@/core/components/ui/card"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { DropdownMenuItem } from "@/core/components/ui/dropdown-menu"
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
import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"
import { getBirFormCatalogEntry } from "@/features/accounting-fmis/bir-form-catalog"

import { TableSkeletonRows } from "../components/table-skeleton-rows"
import { Bir0619FFormModal } from "./0619-f-form-modal"
import {
	calculateTotalRemittance,
	createBlankBir0619FForm,
	formatMoney,
	monthOfLabel,
	type Bir0619FFormData,
} from "./0619-f-model"
import { BIR_0619_F_TEMPLATE_URL, buildFilledBir0619F, pdfBlobFromBytes } from "./0619-f-pdf"
import { BirFormRowActions } from "./bir-form-row-actions"
import { FwtAutoFillPanel } from "./fwt-auto-fill-panel"
import { FwtBooksReview } from "./fwt-books-review"
import { useFwtAutoFill } from "./use-fwt-auto-fill"

type FormRecord = V1Outputs["birForms"]["get"]
const statusLabels: Record<FormRecord["status"], string> = {
	draft: "Draft",
	generated: "Generated",
	reviewed: "Reviewed",
	finalized: "Ready for Filing",
	submitted: "Filed",
	voided: "Voided",
}
const inputClass = "h-9 w-full rounded-md border bg-background px-3 text-sm"
function Field({ label, children }: { label: string; children: ReactElement<{ id?: string }> }) {
	const id = useId()
	return (
		<div className="grid gap-1 text-sm">
			<label htmlFor={id}>{label}</label>
			{cloneElement(children, { id })}
		</div>
	)
}
function Text({
	name,
	label,
	type = "text",
	optional = false,
}: {
	name: string
	label: string
	type?: string
	optional?: boolean
}) {
	return (
		<Field label={label}>
			<input className={inputClass} name={name} type={type} required={!optional} maxLength={500} />
		</Field>
	)
}
function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section className="bg-card space-y-4 rounded-xl border p-5">
			<h2 className="text-lg font-semibold">{title}</h2>
			{children}
		</section>
	)
}

export function Bir0619FWorkspace() {
	const meta = getBirFormCatalogEntry("0619-f")
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState("all")
	const [generationOpen, setGenerationOpen] = useState(false)
	const [registerOpen, setRegisterOpen] = useState(false)
	const [month, setMonth] = useState(() =>
		new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit" })
			.format(new Date())
			.slice(0, 7)
	)
	const [category, setCategory] = useState<FinalTaxCategory>("WF")
	const [complete, setComplete] = useState(false)
	const [original, setOriginal] = useState("")
	const [busy, setBusy] = useState(false)
	const [editor, setEditor] = useState(false)
	const [record, setRecord] = useState<FormRecord | null>(null)
	const [form, setForm] = useState<Bir0619FFormData>(createBlankBir0619FForm)
	const [preview, setPreview] = useState(BIR_0619_F_TEMPLATE_URL)
	const [previewError, setPreviewError] = useState<string | null>(null)
	const state = useQuery(
		orpc.birForms.fwtState.queryOptions({
			input: { month },
			enabled: generationOpen || registerOpen,
		})
	)
	const forms = useQuery(orpc.birForms.list.queryOptions({ input: { formType: "0619-F" } }))
	const ruleMutation = useMutation(
		orpc.birForms.fwtRule.mutationOptions({ meta: { toast: { silent: true } } })
	)
	const eventMutation = useMutation(
		orpc.birForms.fwtEvent.mutationOptions({ meta: { toast: { silent: true } } })
	)
	const remittanceMutation = useMutation(
		orpc.birForms.fwtRemittance.mutationOptions({ meta: { toast: { silent: true } } })
	)
	const prefill = useMutation(
		orpc.birForms.prefill.mutationOptions({ meta: { toast: { silent: true } } })
	)
	const save = useMutation(
		orpc.birForms.save.mutationOptions({ meta: { toast: { silent: true } } })
	)
	const status = useMutation(
		orpc.birForms.setStatus.mutationOptions({ meta: { toast: { silent: true } } })
	)
	const verify = useMutation(
		orpc.birForms.export.mutationOptions({ meta: { toast: { silent: true } } })
	)
	const readOnly = !!record && !["draft", "generated"].includes(record.status)
	const autoFill = useFwtAutoFill<Bir0619FFormData>(input => prefill.mutateAsync(input), setForm)
	function createPreview(nextMonth = month, nextCategory = category) {
		setMonth(nextMonth)
		setCategory(nextCategory)
		setOriginal("")
		setComplete(false)
		setRecord(null)
		setPreview(BIR_0619_F_TEMPLATE_URL)
		setPreviewError(null)
		setEditor(true)
		void autoFill.load(
			{ ...createBlankBir0619FForm(), monthOf: nextMonth, taxTypeCode: nextCategory },
			() => {
				// Send all calendar months for identity prefill; the server explains unsupported third months.
				if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(nextMonth)) throw new Error("Choose a valid month.")
				const lastDay = new Date(
					Date.UTC(Number(nextMonth.slice(0, 4)), Number(nextMonth.slice(5)), 0)
				).getUTCDate()
				return {
					formType: "0619-F",
					periodStart: `${nextMonth}-01`,
					periodEnd: `${nextMonth}-${lastDay}`,
					fwtCategory: nextCategory,
				}
			}
		)
	}

	useEffect(() => {
		if (!editor) return
		let cancelled = false,
			url: string | undefined
		const timer = setTimeout(() => {
			void buildFilledBir0619F(form)
				.then(bytes => {
					if (cancelled) return
					url = URL.createObjectURL(pdfBlobFromBytes(bytes))
					setPreview(url)
					setPreviewError(null)
				})
				.catch(error => {
					if (!cancelled) {
						setPreview(BIR_0619_F_TEMPLATE_URL)
						setPreviewError(String(error.message))
					}
				})
		}, 300)
		return () => {
			cancelled = true
			clearTimeout(timer)
			if (url) URL.revokeObjectURL(url)
		}
	}, [form, editor])

	async function run(action: () => Promise<void>) {
		if (busy) return
		setBusy(true)
		try {
			await action()
		} catch (e) {
			toast.error(e instanceof Error ? e.message : "Unable to complete the operation.")
		} finally {
			setBusy(false)
		}
	}
	async function generate() {
		const period = fwtPeriod(month)
		const result = await prefill.mutateAsync({
			formType: "0619-F",
			periodStart: period.start,
			periodEnd: period.end,
			fwtCategory: category,
			originalFormId: original ? Number(original) : undefined,
			completenessConfirmed: complete,
		})
		const existing = forms.data?.find(
			r =>
				r.formData.monthOf === month &&
				r.formData.taxTypeCode === category &&
				Number(r.formData.originalFormId || 0) === Number(original || 0) &&
				r.status !== "voided"
		)
		if (existing && !["draft", "generated"].includes(existing.status))
			throw new Error(
				"This return is already reviewed or filed. Open it, or choose the filed original when preparing an amendment."
			)
		setRecord(existing ?? null)
		autoFill.reset()
		setForm({
			...createBlankBir0619FForm(),
			...(autoFill.active ? form : {}),
			...existing?.formData,
			...result.formData,
			autoFillPreview: false,
			filingDetailsConfirmed: false,
		} as Bir0619FFormData)
		setGenerationOpen(false)
		setEditor(true)
	}
	async function saveDraft() {
		if (autoFill.active) throw new Error("Review the automatically filled sources before saving.")
		const period = fwtPeriod(form.monthOf)
		const saved = await save.mutateAsync({
			id: record?.id,
			formType: "0619-F",
			formVersion: "January 2018",
			filingYear: Number(form.monthOf.slice(0, 4)),
			periodStart: period.start,
			periodEnd: period.end,
			formData: form,
			templatePath: BIR_0619_F_TEMPLATE_URL,
			status: "generated",
		})
		setRecord(saved)
		setForm({ ...createBlankBir0619FForm(), ...saved.formData } as Bir0619FFormData)
		await forms.refetch()
		toast.success("0619-F draft saved.", { position: "top-center", duration: 2500 })
		return saved
	}
	async function download() {
		const saved = readOnly ? record! : await saveDraft()
		await verify.mutateAsync({ id: saved.id, format: "json" })
		const bytes = await buildFilledBir0619F(
			{ ...createBlankBir0619FForm(), ...saved.formData } as Bir0619FFormData,
			undefined,
			{ final: true }
		)
		const url = URL.createObjectURL(pdfBlobFromBytes(bytes)),
			link = document.createElement("a")
		link.href = url
		link.download = `${saved.formNumber}.pdf`
		link.click()
		setTimeout(() => URL.revokeObjectURL(url), 1000)
	}
	function submit(event: FormEvent<HTMLFormElement>, action: (values: FormData) => Promise<void>) {
		event.preventDefault()
		const element = event.currentTarget,
			values = new FormData(element)
		void run(async () => {
			await action(values)
			element.reset()
			await state.refetch()
			setComplete(false)
			toast.success("Reviewed record saved.")
		})
	}
	const lines = state.data?.lines ?? []
	const ruleRows = state.data?.rules ?? []
	const records = forms.data ?? []
	const filteredRecords = records.filter(row => {
		if (statusFilter !== "all" && row.status !== statusFilter) return false
		return [
			row.formNumber,
			row.taxpayerName,
			row.taxpayerTin,
			row.formData.withholdingAgentName,
			row.formData.tin,
			row.formData.monthOf,
			row.formData.taxTypeCode,
		]
			.join(" ")
			.toLowerCase()
			.includes(search.trim().toLowerCase())
	})
	function openRecord(row: FormRecord) {
		autoFill.reset()
		setRecord(row)
		setForm({ ...createBlankBir0619FForm(), ...row.formData } as Bir0619FFormData)
		setEditor(true)
	}
	function openGeneration(row?: FormRecord) {
		if (row) {
			setMonth(String(row.formData.monthOf))
			setCategory(row.formData.taxTypeCode === "WB" ? "WB" : "WF")
			setOriginal(row.formData.originalFormId ? String(row.formData.originalFormId) : "")
		}
		setComplete(false)
		setGenerationOpen(true)
	}
	async function advanceStatus(row: FormRecord) {
		const next = ["draft", "generated"].includes(row.status)
			? "reviewed"
			: row.status === "reviewed"
				? "finalized"
				: "submitted"
		if (
			next === "submitted" &&
			!window.confirm(
				"Confirm this return was actually filed with BIR. This action only records its status; it does not submit to BIR."
			)
		)
			return
		if (row.status === "draft") await status.mutateAsync({ id: row.id, status: "generated" })
		await status.mutateAsync({ id: row.id, status: next })
		await forms.refetch()
	}
	async function voidRecord(row: FormRecord) {
		if (
			!window.confirm(
				"Void this unfiled return and retain it in the audit history? You can generate a replacement afterwards."
			)
		)
			return
		await status.mutateAsync({ id: row.id, status: "voided" })
		await forms.refetch()
	}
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
						variant="outline"
						disabled={busy}
						onClick={() => setRegisterOpen(true)}
					>
						Withholding records
					</Button>
					<Button
						type="button"
						disabled={busy || forms.isPending || forms.isError}
						onClick={() => createPreview()}
					>
						Create BIR Form 0619-F
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				{forms.isError ? (
					<div
						role="alert"
						className="border-destructive text-destructive rounded-lg border p-4 text-sm"
					>
						Unable to load saved BIR forms.{" "}
						<Button size="sm" variant="outline" onClick={() => void forms.refetch()}>
							Retry
						</Button>
					</div>
				) : forms.isPending ? (
					<span role="status" className="sr-only">
						Loading saved forms…
					</span>
				) : filteredRecords.length === 0 ? (
					<p role="status" className="text-muted-foreground rounded-lg border p-4 text-sm">
						{records.length
							? "No forms match these filters."
							: "No saved forms yet. Create a form to get started."}
					</p>
				) : null}
				<div className="space-y-3">
					<div className="mb-3 flex flex-wrap items-center justify-between gap-3">
						<div className="flex items-center gap-2">
							<span className="text-muted-foreground text-xs">
								Showing {filteredRecords.length} of {records.length}
							</span>
							{(search || statusFilter !== "all") && (
								<Button
									type="button"
									variant="outline"
									size="sm"
									onClick={() => {
										setSearch("")
										setStatusFilter("all")
									}}
								>
									Reset filters
								</Button>
							)}
						</div>
					</div>
					<div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]">
						<div className="space-y-2">
							<Label htmlFor="bir-form-search">Search</Label>
							<Input
								id="bir-form-search"
								value={search}
								onChange={e => setSearch(e.target.value)}
								placeholder="Search form no., taxpayer, TIN, or period"
							/>
						</div>
						<div className="space-y-2">
							<Label htmlFor="bir-form-status">Status</Label>
							<Select value={statusFilter} onValueChange={value => setStatusFilter(value || "all")}>
								<SelectTrigger id="bir-form-status" className="h-9 w-full">
									<SelectValue placeholder="Status">
										{statusFilter === "all"
											? "All statuses"
											: statusLabels[statusFilter as FormRecord["status"]]}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">All statuses</SelectItem>
									{Object.entries(statusLabels).map(([value, label]) => (
										<SelectItem key={value} value={value}>
											{label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
					</div>
				</div>
				<Card className="gap-0 overflow-hidden rounded-lg py-0 shadow-none">
					<CardContent className="p-0">
						<RecordTableViewport className="overflow-x-auto" label="Saved BIR 0619-F forms">
							<table className="w-full min-w-[840px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>
										<th className="px-4 py-3 font-semibold">Withholding Agent</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Month</th>
										<th className="px-4 py-3 text-right font-semibold">Total Remittance</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{forms.isPending && <TableSkeletonRows columnCount={7} />}
									{filteredRecords.map(row => {
										const data = {
											...createBlankBir0619FForm(),
											...row.formData,
										} as Bir0619FFormData
										const editable = ["draft", "generated"].includes(row.status)
										const canAdvance = ["draft", "generated", "reviewed", "finalized"].includes(
											row.status
										)
										return (
											<tr key={row.id} className="border-b last:border-0">
												<td className="px-4 py-4 align-top font-medium">{row.formNumber}</td>
												<td className="px-4 py-4 align-top">
													{data.withholdingAgentName ||
														row.taxpayerName ||
														"No withholding agent entered"}
												</td>
												<td className="whitespace-nowrap px-4 py-4 align-top">
													{data.tin || row.taxpayerTin || "-"}
												</td>
												<td className="whitespace-nowrap px-4 py-4 align-top">
													{monthOfLabel(data) || "-"}
												</td>
												<td className="whitespace-nowrap px-4 py-4 text-right align-top">
													PHP {formatMoney(calculateTotalRemittance(data))}
												</td>
												<td className="px-4 py-4 align-top">
													<Badge variant={row.status === "draft" ? "secondary" : "default"}>
														{statusLabels[row.status]}
													</Badge>
												</td>
												<td className="px-4 py-4 text-right align-top">
													<BirFormRowActions formNumber={row.formNumber} disabled={busy}>
														<DropdownMenuItem onClick={() => openRecord(row)}>
															<HugeiconsIcon
																icon={Eye}
																className="mr-2 h-4 w-4"
																aria-hidden="true"
															/>
															Open Form
														</DropdownMenuItem>
														{canAdvance && (
															<>
																{editable && (
																	<DropdownMenuItem onClick={() => openGeneration(row)}>
																		<HugeiconsIcon
																			icon={RefreshIcon}
																			className="mr-2 h-4 w-4"
																			aria-hidden="true"
																		/>
																		Refresh from system data
																	</DropdownMenuItem>
																)}
																<DropdownMenuItem
																	onClick={() => void run(() => advanceStatus(row))}
																>
																	<HugeiconsIcon
																		icon={CheckmarkCircle02Icon}
																		className="mr-2 h-4 w-4"
																		aria-hidden="true"
																	/>
																	{editable
																		? "Mark reviewed"
																		: row.status === "reviewed"
																			? "Finalize"
																			: "Record actual filing"}
																</DropdownMenuItem>
																<DropdownMenuItem
																	variant="destructive"
																	onClick={() => void run(() => voidRecord(row))}
																>
																	<HugeiconsIcon
																		icon={Cancel01Icon}
																		className="mr-2 h-4 w-4"
																		aria-hidden="true"
																	/>
																	Void
																</DropdownMenuItem>
															</>
														)}
													</BirFormRowActions>
												</td>
											</tr>
										)
									})}
								</tbody>
							</table>
						</RecordTableViewport>
					</CardContent>
				</Card>
			</div>
			<Dialog
				open={generationOpen}
				onOpenChange={open => {
					if (!busy) setGenerationOpen(open)
				}}
			>
				<DialogContent className="sm:max-w-2xl">
					<DialogHeader>
						<DialogTitle>Create BIR Form 0619-F</DialogTitle>
						<DialogDescription>
							Choose the withholding month and category to fill the form from reviewed system data.
						</DialogDescription>
					</DialogHeader>
					{state.error && (
						<p role="alert" className="text-destructive">
							Unable to load the withholding register.{" "}
							<Button size="sm" variant="outline" onClick={() => void state.refetch()}>
								Retry
							</Button>
						</p>
					)}
					<div className="space-y-4">
						<div className="grid gap-3 sm:grid-cols-2">
							<Field label="Withholding month">
								<Input
									type="month"
									value={month}
									onChange={e => {
										setMonth(e.target.value)
										setOriginal("")
										setComplete(false)
									}}
								/>
							</Field>
							<Field label="Tax category">
								<select
									className={inputClass}
									value={category}
									onChange={e => {
										setCategory(e.target.value as FinalTaxCategory)
										setOriginal("")
										setComplete(false)
									}}
								>
									<option value="WF">WF · Other final income taxes</option>
									<option value="WB">WB · Deposits / substitutes / trusts</option>
								</select>
							</Field>
							<Field label="Original return to amend">
								<select
									className={inputClass}
									value={original}
									onChange={e => setOriginal(e.target.value)}
								>
									<option value="">New original return</option>
									{forms.data
										?.filter(
											r =>
												r.status === "submitted" &&
												r.formData.monthOf === month &&
												r.formData.taxTypeCode === category
										)
										.map(r => (
											<option key={r.id} value={r.id}>
												{r.formNumber}
											</option>
										))}
								</select>
							</Field>
						</div>
						<p className="text-muted-foreground text-sm">
							Only the first two months of each calendar quarter use this form. All relevant
							liabilities must be posted at the correct recognition date. Sales withholding credits
							and purchase VAT are excluded.
						</p>
						<label className="flex items-start gap-2 text-sm">
							<input
								type="checkbox"
								checked={complete}
								onChange={e => setComplete(e.target.checked)}
							/>
							I reviewed this company’s books and confirmed all final-withholding liabilities are
							posted and classified, including any nil return.
						</label>
					</div>
					<DialogFooter>
						<Button variant="outline" disabled={busy} onClick={() => setGenerationOpen(false)}>
							Cancel
						</Button>
						<Button
							disabled={busy || !complete || state.isLoading || !!state.error}
							onClick={() => void run(generate)}
						>
							Generate / refresh draft
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
			<Dialog
				open={registerOpen}
				onOpenChange={open => {
					if (!busy) setRegisterOpen(open)
				}}
			>
				<DialogContent className="w-[calc(100vw-2rem)] sm:max-w-5xl">
					<DialogHeader>
						<DialogTitle>Withholding records</DialogTitle>
						<DialogDescription>
							Review the sources, tax rules and remittance evidence used to generate BIR 0619-F.
						</DialogDescription>
					</DialogHeader>
					<Field label="Register month">
						<Input
							type="month"
							value={month}
							onChange={e => {
								setMonth(e.target.value)
								setOriginal("")
								setComplete(false)
							}}
						/>
					</Field>
					{state.isLoading && (
						<p role="status" className="text-muted-foreground text-sm">
							Loading withholding records...
						</p>
					)}
					{state.error && (
						<p role="alert" className="text-destructive">
							Unable to load the withholding register.{" "}
							<Button size="sm" variant="outline" onClick={() => void state.refetch()}>
								Retry
							</Button>
						</p>
					)}
					<div className="space-y-4">
						<FwtBooksReview reviews={state.data?.books ? [state.data.books] : []} />
						<Section title="Reviewed withholding register">
							<p className="text-muted-foreground text-sm">
								A purchase invoice can supply the taxable base. Classify its posted withholding
								liability journal, including the payee’s tax status and supporting evidence. If the
								invoice posting contains no FWT liability, record the proper reclassification in
								General Journal first.
							</p>
							<div className="overflow-x-auto">
								<table className="w-full text-sm">
									<thead>
										<tr className="border-b text-left">
											<th>Entry</th>
											<th>Payee</th>
											<th>Recognition</th>
											<th>Tax base</th>
											<th>Withheld</th>
											<th>Journal line</th>
										</tr>
									</thead>
									<tbody>
										{state.data?.events.map(e => (
											<tr key={String(e.id)} className="border-b">
												<td className="py-2">{String(e.id)}</td>
												<td>
													{String(
														(e.snapshot as { payee?: { name?: string } }).payee?.name ??
															e.supplierId
													)}
												</td>
												<td>{String(e.recognitionDate)}</td>
												<td>{String(e.taxBase)}</td>
												<td>{String(e.taxWithheld)}</td>
												<td>{String(e.journalLineId)}</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
							<details>
								<summary className="cursor-pointer font-medium">
									Classify a posted withholding line
								</summary>
								<form
									className="mt-4 grid gap-3 md:grid-cols-3"
									onSubmit={e =>
										submit(e, async values => {
											await eventMutation.mutateAsync({
												ruleId: Number(values.get("ruleId")),
												journalLineId: Number(values.get("journalLineId")),
												supplierId: Number(values.get("supplierId")),
												purchaseInvoiceId: values.get("purchaseInvoiceId")
													? Number(values.get("purchaseInvoiceId"))
													: undefined,
												taxBase: String(values.get("taxBase")),
												recognitionDate: String(values.get("recognitionDate")),
												recognitionBasis: String(values.get("recognitionBasis")),
												evidenceReference: String(values.get("evidenceReference")),
												reviewed: true,
											})
										})
									}
								>
									<Field label="Reviewed tax rule">
										<select name="ruleId" className={inputClass} required>
											<option value="">Select rule</option>
											{ruleRows.map(r => (
												<option key={String(r.id)} value={String(r.id)}>
													{String((r.configuration as Record<string, unknown>).name)} ·{" "}
													{String(r.category)} ·{" "}
													{String((r.configuration as Record<string, unknown>).rate)}%
												</option>
											))}
										</select>
									</Field>
									<Field label="Posted credit line">
										<select
											name="journalLineId"
											className={inputClass}
											required
											onChange={e => {
												const line = lines.find(l => l.id === Number(e.target.value))
												const field = e.currentTarget.form?.elements.namedItem(
													"recognitionDate"
												) as HTMLInputElement | null
												if (field && line) field.value = line.date
											}}
										>
											<option value="">Select journal credit</option>
											{lines
												.filter(l => Number(l.credit) > 0)
												.map(l => (
													<option key={l.id} value={l.id}>
														{l.reference} · line {l.id} · PHP {l.credit}
													</option>
												))}
										</select>
									</Field>
									<Field label="Payee">
										<select name="supplierId" className={inputClass} required>
											<option value="">Select payee</option>
											{state.data?.suppliers.map(s => (
												<option key={s.id} value={s.id}>
													{s.name} · {s.tin || "TIN missing"}
												</option>
											))}
										</select>
									</Field>
									<Field label="Purchase invoice (when applicable)">
										<select
											name="purchaseInvoiceId"
											className={inputClass}
											onChange={e => {
												const invoice = state.data?.invoices.find(
													i => i.id === Number(e.target.value)
												)
												const element = e.currentTarget.form
												if (invoice && element) {
													;(element.elements.namedItem("taxBase") as HTMLInputElement).value =
														invoice.grossAmount
													;(element.elements.namedItem("supplierId") as HTMLSelectElement).value =
														String(invoice.supplierId)
												}
											}}
										>
											<option value="">Other supported income payment</option>
											{state.data?.invoices.map(i => (
												<option key={i.id} value={i.id}>
													{i.invoiceNo} · PHP {i.grossAmount}
												</option>
											))}
										</select>
									</Field>
									<Text name="taxBase" label="Reviewed taxable base (PHP)" />
									<Text name="recognitionDate" label="Recognition date" type="date" />
									<Text name="recognitionBasis" label="Why withholding arose on this date" />
									<Text
										name="evidenceReference"
										label="Supporting document reference / archive path"
									/>
									<label className="flex items-start gap-2 text-sm">
										<input type="checkbox" required />I verified the income ATC, rate, payee
										classification, residency and any treaty evidence for this transaction.
									</label>
									<Button disabled={busy} type="submit">
										Save reviewed entry
									</Button>
								</form>
							</details>
						</Section>
						<Section title="Final-withholding rules">
							{ruleRows.map(r => {
								const c = r.configuration as Record<string, unknown>
								return (
									<p key={String(r.id)} className="text-sm">
										{String(c.name)} · {String(r.category)}/{String(c.incomeAtc)} · {String(c.rate)}
										% · {String(r.effectiveFrom)} to {String(r.effectiveTo)}
									</p>
								)
							})}
							<details>
								<summary className="cursor-pointer font-medium">
									Add a reviewed effective-dated rule
								</summary>
								<p className="text-muted-foreground mt-2 text-sm">
									Rules are append-only. Confirm the applicable BIR regulation and payee treatment.
									No default tax rate is assumed; each category requires a dedicated liability
									account.
								</p>
								<form
									className="mt-4 grid gap-3 md:grid-cols-3"
									onSubmit={e =>
										submit(e, async values => {
											const input = Object.fromEntries(values) as Record<string, string>
											fwtTax("100", input.rate!)
											await ruleMutation.mutateAsync({
												...input,
												payableAccountId: Number(input.payableAccountId),
											} as V1Inputs["birForms"]["fwtRule"])
										})
									}
								>
									<Text name="name" label="Rule name" />
									<Field label="Tax category">
										<select className={inputClass} name="category">
											<option value="WF">WF</option>
											<option value="WB">WB</option>
										</select>
									</Field>
									<Text name="incomeAtc" label="Income ATC (not WMF10/WMF20)" />
									<Text name="incomeNature" label="Nature of income" />
									<Text name="payeeClassification" label="Eligible payee classification" />
									<Text name="residency" label="Eligible tax residency" />
									<Text name="rate" label="Reviewed rate (%)" />
									<Text name="effectiveFrom" label="Effective from" type="date" />
									<Text name="effectiveTo" label="Effective through" type="date" />
									<Text name="legalBasis" label="BIR regulation / legal basis" />
									<Text name="treatyEvidence" label="Treaty evidence (if applicable)" optional />
									<Field label="Dedicated FWT liability account">
										<select className={inputClass} name="payableAccountId" required>
											<option value="">Select account</option>
											{state.data?.accounts.map(a => (
												<option key={a.id} value={a.id}>
													{a.code} · {a.name}
												</option>
											))}
										</select>
									</Field>
									<label className="flex gap-2 text-sm">
										<input type="checkbox" required />I reviewed this classification and its legal
										basis.
									</label>
									<Button type="submit" disabled={busy}>
										Save reviewed rule
									</Button>
								</form>
							</details>
						</Section>
						<Section title="BIR remittance evidence">
							<p className="text-muted-foreground text-sm">
								Link actual BIR payments to a filed return. Supplier payments do not qualify.
								Verified basic-tax payments populate item 16 only on an amendment to the same month
								and category.
							</p>
							{state.data?.remittances.map(p => (
								<p className="text-sm" key={String(p.id)}>
									Return #{String(p.formId)} · {String(p.paymentDate)} · PHP {String(p.basicTax)} ·{" "}
									{String((p.snapshot as Record<string, unknown>).reference)}
								</p>
							))}
							<details>
								<summary className="cursor-pointer font-medium">
									Record an actual BIR remittance
								</summary>
								<form
									className="mt-4 grid gap-3 md:grid-cols-3"
									onSubmit={e =>
										submit(e, async values => {
											await remittanceMutation.mutateAsync({
												formId: Number(values.get("formId")),
												journalLineId: Number(values.get("journalLineId")),
												basicTax: String(values.get("basicTax")),
												paymentDate: String(values.get("paymentDate")),
												reference: String(values.get("reference")),
												evidenceReference: String(values.get("evidenceReference")),
												reviewed: true,
											})
										})
									}
								>
									<Field label="Filed return">
										<select name="formId" className={inputClass} required>
											<option value="">Select filed return</option>
											{forms.data
												?.filter(r => r.status === "submitted")
												.map(r => (
													<option key={r.id} value={r.id}>
														{r.formNumber}
													</option>
												))}
										</select>
									</Field>
									<Field label="Posted basic-tax debit (selected month)">
										<select name="journalLineId" className={inputClass} required>
											<option value="">Select liability debit</option>
											{lines
												.filter(l => Number(l.debit) > 0)
												.map(l => (
													<option key={l.id} value={l.id}>
														{l.reference} · line {l.id} · PHP {l.debit}
													</option>
												))}
										</select>
									</Field>
									<Text name="basicTax" label="Basic tax paid (PHP, excluding penalties)" />
									<Text name="paymentDate" label="Actual payment date" type="date" />
									<Text name="reference" label="BIR / bank confirmation number" />
									<Text name="evidenceReference" label="Payment evidence reference" />
									<label className="flex gap-2 text-sm">
										<input type="checkbox" required />I verified the actual BIR payment evidence.
									</label>
									<Button type="submit" disabled={busy}>
										Save payment evidence
									</Button>
								</form>
							</details>
						</Section>
					</div>
					<DialogFooter>
						<Button variant="outline" disabled={busy} onClick={() => setRegisterOpen(false)}>
							Close
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
			<Bir0619FFormModal
				open={editor}
				editing={!!record}
				form={form}
				onFormChange={setForm}
				onOpenChange={open => {
					if (!open) autoFill.reset()
					setEditor(open)
				}}
				disableActions={autoFill.active}
				isAutoFilling={autoFill.loading}
				autoFillPanel={
					autoFill.active ? (
						<FwtAutoFillPanel
							loading={autoFill.loading}
							issues={autoFill.issues}
							books={<FwtBooksReview reviews={form.fwtBooks ? [form.fwtBooks] : []} />}
							onRefresh={() => createPreview()}
							onReview={() => {
								setEditor(false)
								openGeneration()
							}}
						>
							<label className="grid gap-1 text-sm">
								Month
								<Input type="month" value={month} onChange={e => createPreview(e.target.value)} />
							</label>
							<label className="grid gap-1 text-sm">
								Tax category
								<select
									className={inputClass}
									value={category}
									onChange={e => createPreview(month, e.target.value as FinalTaxCategory)}
								>
									<option value="WF">WF — Other final taxes</option>
									<option value="WB">WB — Deposit interest</option>
								</select>
							</label>
						</FwtAutoFillPanel>
					) : undefined
				}
				onSave={() =>
					void run(async () => {
						await saveDraft()
					})
				}
				onDownload={() => void run(download)}
				isGenerating={busy}
				isSaving={busy}
				readOnly={readOnly}
				previewSource={preview}
				previewError={previewError}
			/>
		</PsmsModulePage>
	)
}
