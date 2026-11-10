"use client"

import { useEffect, useState, type FormEvent } from "react"
import Link from "next/link"
import {
	Cancel01Icon,
	CheckmarkCircle02Icon,
	Download01Icon,
	Eye,
	RefreshIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { toast } from "sonner"

import { fqPeriod, fqTotals } from "@repo/contracts/bir-1601fq"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { DropdownMenuItem } from "@/core/components/ui/dropdown-menu"
import { Input } from "@/core/components/ui/input"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { useAuth } from "@/services/better-auth/context/auth-provider"
import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"
import { useBirFormsQuery } from "@/features/bir-compliance/api/use-bir-compliance"

import { Bir1601FQFormModal, Bir1601FQGeneratedContext } from "./1601-fq-form-modal"
import { createBlankBir1601FQForm, type Bir1601FQFormData } from "./1601-fq-model"
import { BIR_1601_FQ_TEMPLATE_URL, buildFilledBir1601FQ, pdfBlobFromBytes } from "./1601-fq-pdf"
import { BirFormRowActions } from "./bir-form-row-actions"
import { FwtAutoFillPanel } from "./fwt-auto-fill-panel"
import { FwtBooksReview } from "./fwt-books-review"
import { useFwtAutoFill } from "./use-fwt-auto-fill"

type RecordRow = V1Outputs["birForms"]["get"]
const inputClass = "h-9 w-full rounded-md border bg-background px-3 text-sm"
function Field({
	name,
	label,
	type = "text",
	optional = false,
	value,
}: {
	name: string
	label: string
	type?: string
	optional?: boolean
	value?: string
}) {
	return (
		<label className="grid gap-1 text-sm">
			{label}
			<input
				name={name}
				type={type}
				defaultValue={value}
				className={inputClass}
				required={!optional}
				maxLength={500}
			/>
		</label>
	)
}
function downloadBlob(blob: Blob, filename: string) {
	const url = URL.createObjectURL(blob),
		link = document.createElement("a")
	link.href = url
	link.download = filename
	link.click()
	setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function Bir1601FQWorkspace() {
	const initial = createBlankBir1601FQForm()
	const [year, setYear] = useState(initial.year),
		[quarter, setQuarter] = useState(initial.quarter)
	const [generation, setGeneration] = useState(false),
		[register, setRegister] = useState(false),
		[editor, setEditor] = useState(false)
	const [complete, setComplete] = useState(false),
		[original, setOriginal] = useState("")
	const [form, setForm] = useState(initial),
		[record, setRecord] = useState<RecordRow | null>(null)
	const [preview, setPreview] = useState(BIR_1601_FQ_TEMPLATE_URL),
		[previewError, setPreviewError] = useState<string | null>(null)
	const [busy, setBusy] = useState(false),
		[error, setError] = useState("")
	const [search, setSearch] = useState(""),
		[statusFilter, setStatusFilter] = useState("all")
	const [reviewEvent, setReviewEvent] = useState(""),
		[treatment, setTreatment] = useState<"regular" | "treaty">("regular")
	const [paymentMonth, setPaymentMonth] = useState(
		`${year}-${String(Number(quarter) * 3).padStart(2, "0")}`
	)
	const { session } = useAuth(),
		actorId = session?.user?.id
	const forms = useBirFormsQuery({ formType: "1601-FQ" })
	const allForms = useBirFormsQuery({}, register)
	const stateOptions = orpc.birForms.fqState.queryOptions({
		input: { year: Number(year), quarter: Number(quarter) },
	})
	const state = useQuery({
		...stateOptions,
		queryKey: [...stateOptions.queryKey, actorId],
		enabled: (generation || register) && /^\d{4}$/.test(year) && !!actorId,
	})
	const monthlyOptions = orpc.birForms.fwtState.queryOptions({ input: { month: paymentMonth } })
	const monthly = useQuery({
		...monthlyOptions,
		queryKey: [...monthlyOptions.queryKey, actorId],
		enabled: register && /^\d{4}-\d{2}$/.test(paymentMonth) && !!actorId,
	})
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
	const review = useMutation(
		orpc.birForms.fqReview.mutationOptions({ meta: { toast: { silent: true } } })
	)
	const remittance = useMutation(
		orpc.birForms.fwtRemittance.mutationOptions({ meta: { toast: { silent: true } } })
	)
	const readOnly = !!record && !["draft", "generated"].includes(record.status)
	const autoFill = useFwtAutoFill<Bir1601FQFormData>(input => prefill.mutateAsync(input), setForm)
	function createPreview(nextYear = year, nextQuarter = quarter) {
		setYear(nextYear)
		setQuarter(nextQuarter)
		setOriginal("")
		setComplete(false)
		setRecord(null)
		setPreview(BIR_1601_FQ_TEMPLATE_URL)
		setPreviewError(null)
		setEditor(true)
		void autoFill.load(
			{ ...createBlankBir1601FQForm(), year: nextYear, quarter: nextQuarter },
			() => {
				const period = fqPeriod(nextYear, nextQuarter)
				return { formType: "1601-FQ", periodStart: period.start, periodEnd: period.end }
			}
		)
	}
	const records = (forms.data ?? []).filter(
		r =>
			(statusFilter === "all" || r.status === statusFilter) &&
			`${r.formNumber} ${r.taxpayerName} ${r.taxpayerTin}`
				.toLowerCase()
				.includes(search.toLowerCase())
	)

	useEffect(() => {
		if (!editor) return
		let cancelled = false,
			url: string | undefined
		const timer = setTimeout(
			() =>
				void buildFilledBir1601FQ(form)
					.then(bytes => {
						if (cancelled) return
						url = URL.createObjectURL(pdfBlobFromBytes(bytes))
						setPreview(url)
						setPreviewError(null)
					})
					.catch(e => {
						if (!cancelled) {
							setPreview(BIR_1601_FQ_TEMPLATE_URL)
							setPreviewError(e.message)
						}
					}),
			250
		)
		return () => {
			cancelled = true
			clearTimeout(timer)
			if (url) URL.revokeObjectURL(url)
		}
	}, [editor, form])
	async function run(action: () => Promise<unknown>) {
		if (busy) return
		setBusy(true)
		setError("")
		try {
			await action()
		} catch (e) {
			const message = e instanceof Error ? e.message : "Unable to complete this operation."
			setError(message)
			toast.error(message)
		} finally {
			setBusy(false)
		}
	}
	function openGeneration(row?: RecordRow) {
		if (row) {
			setYear(String(row.formData.year))
			setQuarter(String(row.formData.quarter) as typeof quarter)
			setOriginal(String(row.formData.originalFormId ?? ""))
		} else setOriginal("")
		setComplete(false)
		setError("")
		setGeneration(true)
	}
	async function generate(manual = false) {
		const p = fqPeriod(year, quarter)
		const result = await prefill.mutateAsync({
			formType: "1601-FQ",
			periodStart: p.start,
			periodEnd: p.end,
			completenessConfirmed: !manual && complete,
			originalFormId: original ? Number(original) : undefined,
		})
		if (!manual && !result.supported) throw new Error(result.reason ?? "Sources are not ready.")
		const existing = manual
			? undefined
			: forms.data?.find(
					r =>
						r.status !== "voided" &&
						r.formData.fqVersion === 1 &&
						r.formData.year === year &&
						r.formData.quarter === quarter &&
						Number(r.formData.originalFormId ?? 0) === Number(original || 0)
				)
		if (existing && !["draft", "generated"].includes(existing.status))
			throw new Error(
				"This return is already reviewed or filed. Open it or prepare an amendment from the filed original."
			)
		setRecord(existing ?? null)
		autoFill.reset()
		setForm({
			...createBlankBir1601FQForm(),
			...(!manual && autoFill.active ? form : {}),
			...existing?.formData,
			...result.formData,
			autoFillPreview: false,
			year,
			quarter,
			tin: String(result.formData.tin ?? result.formData.taxpayerTin ?? ""),
			withholdingAgentName: String(
				result.formData.withholdingAgentName ?? result.formData.taxpayerName ?? ""
			),
			filingDetailsConfirmed: false,
		} as Bir1601FQFormData)
		setGeneration(false)
		setEditor(true)
	}
	async function saveDraft() {
		if (autoFill.active) throw new Error("Review the automatically filled sources before saving.")
		const p = fqPeriod(form.year, form.quarter)
		const saved = await save.mutateAsync({
			id: record?.id,
			formType: "1601-FQ",
			formVersion: "September 2020",
			filingYear: Number(form.year),
			periodStart: p.start,
			periodEnd: p.end,
			formData: form,
			templatePath: BIR_1601_FQ_TEMPLATE_URL,
			status: form.fqVersion === 1 ? "generated" : "draft",
		})
		setRecord(saved)
		setForm({ ...createBlankBir1601FQForm(), ...saved.formData } as Bir1601FQFormData)
		await forms.refetch()
		toast.success("1601-FQ draft saved.")
		return saved
	}
	async function download() {
		const saved = readOnly ? record! : await saveDraft()
		const generated = saved.formData.fqVersion === 1
		if (generated) await verify.mutateAsync({ id: saved.id, format: "json" })
		downloadBlob(
			pdfBlobFromBytes(
				await buildFilledBir1601FQ(
					{ ...createBlankBir1601FQForm(), ...saved.formData } as Bir1601FQFormData,
					undefined,
					{ final: generated }
				)
			),
			`${saved.formNumber}${generated ? "" : "-draft"}.pdf`
		)
	}
	function open(row: RecordRow) {
		autoFill.reset()
		setRecord(row)
		setForm({ ...createBlankBir1601FQForm(), ...row.formData } as Bir1601FQFormData)
		setEditor(true)
	}
	async function advance(row: RecordRow) {
		const next =
			row.status === "generated"
				? "reviewed"
				: row.status === "reviewed"
					? "finalized"
					: "submitted"
		if (
			next === "submitted" &&
			!window.confirm(
				"Confirm this return was actually filed with BIR. This only records the filing; it does not submit or pay it."
			)
		)
			return
		await status.mutateAsync({ id: row.id, status: next })
		await forms.refetch()
	}
	function submit(
		event: FormEvent<HTMLFormElement>,
		action: (values: FormData) => Promise<unknown>
	) {
		event.preventDefault()
		const values = new FormData(event.currentTarget)
		void run(async () => {
			await action(values)
			await state.refetch()
			setComplete(false)
			toast.success("Reviewed evidence saved.")
		})
	}
	function payeeExport(row: RecordRow) {
		const csv = (value: unknown) => {
			let text = String(value ?? "")
			if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
			return `"${text.replaceAll('"', '""')}"`
		}
		const sources = (row.formData.fqSources ?? []) as Record<string, unknown>[]
		const lines = [
			[
				"Payee",
				"TIN",
				"Recognition date",
				"Income ATC",
				"Treatment",
				"Income base",
				"Rate",
				"Tax withheld",
				"Source journal",
			],
		]
		for (const source of sources) {
			const payee = source.payee as Record<string, unknown>
			lines.push(
				[
					payee?.name,
					payee?.tin,
					source.recognitionDate,
					source.atc,
					source.treatment,
					source.taxBase,
					source.rate,
					source.taxWithheld,
					source.journalReference,
				].map(v => String(v ?? ""))
			)
		}
		downloadBlob(
			new Blob([`\uFEFF${lines.map(line => line.map(csv).join(",")).join("\r\n")}`], {
				type: "text/csv;charset=utf-8",
			}),
			`${row.formNumber}-payee-reconciliation.csv`
		)
	}
	const periods = (
		<div className="grid gap-3 sm:grid-cols-2">
			<label className="grid gap-1 text-sm">
				Year
				<Input
					value={year}
					onChange={e => {
						setYear(e.target.value)
						setComplete(false)
					}}
					inputMode="numeric"
					maxLength={4}
				/>
			</label>
			<label className="grid gap-1 text-sm">
				Quarter
				<select
					aria-label="Quarter"
					className={inputClass}
					value={quarter}
					onChange={e => {
						setQuarter(e.target.value as typeof quarter)
						setComplete(false)
					}}
				>
					{[1, 2, 3, 4].map(q => (
						<option key={q} value={q}>
							Q{q}
						</option>
					))}
				</select>
			</label>
		</div>
	)
	return (
		<PsmsModulePage
			title="BIR Form 1601-FQ"
			description="Quarterly Remittance Return of Final Income Taxes Withheld"
			breadcrumbs={[
				{ label: "Accounting", href: "/accounting" },
				{ label: "BIR Forms", href: "/accounting/bir-forms" },
				{ label: "1601-FQ" },
			]}
		>
			<div className="space-y-4">
				<div className="flex flex-wrap justify-between gap-3">
					<div className="flex gap-2">
						<Input
							aria-label="Search returns"
							placeholder="Search returns"
							value={search}
							onChange={e => setSearch(e.target.value)}
						/>
						<select
							className={inputClass}
							aria-label="Status"
							value={statusFilter}
							onChange={e => setStatusFilter(e.target.value)}
						>
							<option value="all">All statuses</option>
							{["draft", "generated", "reviewed", "finalized", "submitted", "voided"].map(s => (
								<option key={s}>{s}</option>
							))}
						</select>
					</div>
					<div className="flex gap-2">
						<Button
							variant="outline"
							onClick={() => {
								setError("")
								setRegister(true)
							}}
						>
							Quarterly source review
						</Button>
						<Button onClick={() => createPreview()}>Create BIR Form</Button>
					</div>
				</div>
				{error && (
					<p role="alert" className="text-destructive text-sm">
						{error}
					</p>
				)}
				{forms.error && <p role="alert">{forms.error.message}</p>}
				<RecordTableViewport>
					<table className="w-full text-sm">
						<thead>
							<tr className="border-b text-left">
								{["Form number", "Taxpayer", "Quarter", "Amount due", "Status", "Actions"].map(
									h => (
										<th key={h} className="p-3">
											{h}
										</th>
									)
								)}
							</tr>
						</thead>
						<tbody>
							{records.map(row => (
								<tr key={row.id} className="border-b">
									<td className="p-3">{row.formNumber}</td>
									<td className="p-3">{row.taxpayerName}</td>
									<td className="p-3">
										Q{String(row.formData.quarter)} {String(row.formData.year)}
									</td>
									<td className="p-3">{fqTotals(row.formData).total}</td>
									<td className="p-3">
										{row.status === "finalized" ? "Ready for Filing" : row.status}
									</td>
									<td className="p-3">
										<BirFormRowActions formNumber={row.formNumber}>
											<DropdownMenuItem onClick={() => open(row)}>
												<HugeiconsIcon icon={Eye} className="mr-2 h-4 w-4" aria-hidden="true" />
												Open
											</DropdownMenuItem>
											{["draft", "generated"].includes(row.status) && (
												<DropdownMenuItem onClick={() => openGeneration(row)}>
													<HugeiconsIcon
														icon={RefreshIcon}
														className="mr-2 h-4 w-4"
														aria-hidden="true"
													/>
													Refresh sources
												</DropdownMenuItem>
											)}
											{["generated", "reviewed", "finalized"].includes(row.status) && (
												<DropdownMenuItem
													disabled={busy}
													onClick={() => void run(() => advance(row))}
												>
													<HugeiconsIcon
														icon={CheckmarkCircle02Icon}
														className="mr-2 h-4 w-4"
														aria-hidden="true"
													/>
													{row.status === "generated"
														? "Mark reviewed"
														: row.status === "reviewed"
															? "Ready for filing"
															: "Record actual filing"}
												</DropdownMenuItem>
											)}
											{row.formData.fqVersion === 1 && (
												<DropdownMenuItem onClick={() => payeeExport(row)}>
													<HugeiconsIcon
														icon={Download01Icon}
														className="mr-2 h-4 w-4"
														aria-hidden="true"
													/>
													Payee reconciliation
												</DropdownMenuItem>
											)}
											{row.status !== "submitted" && row.status !== "voided" && (
												<DropdownMenuItem
													variant="destructive"
													disabled={busy}
													onClick={() => {
														if (
															window.confirm(
																"Void this unfiled return while retaining its history?"
															)
														)
															void run(async () => {
																await status.mutateAsync({ id: row.id, status: "voided" })
																await forms.refetch()
															})
													}}
												>
													<HugeiconsIcon
														icon={Cancel01Icon}
														className="mr-2 h-4 w-4"
														aria-hidden="true"
													/>
													Void
												</DropdownMenuItem>
											)}
										</BirFormRowActions>
									</td>
								</tr>
							))}
							{!records.length && (
								<tr>
									<td className="text-muted-foreground p-8 text-center" colSpan={6}>
										{forms.isPending ? "Loading returns…" : "No 1601-FQ returns found."}
									</td>
								</tr>
							)}
						</tbody>
					</table>
				</RecordTableViewport>
			</div>
			<Dialog open={generation} onOpenChange={setGeneration}>
				<DialogContent className="sm:max-w-2xl">
					<DialogHeader>
						<DialogTitle>Create BIR Form 1601-FQ</DialogTitle>
						<DialogDescription>
							Generate from all three months of reviewed withholding events and verified BIR
							remittances.
						</DialogDescription>
					</DialogHeader>
					{periods}
					<label className="grid gap-1 text-sm">
						Filed original (amendments only)
						<select
							aria-label="Filed original (amendments only)"
							className={inputClass}
							value={original}
							onChange={e => setOriginal(e.target.value)}
						>
							<option value="">Original return</option>
							{forms.data
								?.filter(
									r =>
										r.status === "submitted" &&
										r.formData.year === year &&
										r.formData.quarter === quarter
								)
								.map(r => (
									<option key={r.id} value={r.id}>
										{r.formNumber}
									</option>
								))}
						</select>
					</label>
					<p className="text-muted-foreground text-sm">
						{state.data?.events.length ?? 0} source events in this quarter. Review quarterly
						classifications before generating. Supplier payments are not BIR remittances.
					</p>
					<FwtBooksReview reviews={state.data?.books ?? []} />
					<label className="flex gap-2 text-sm">
						<input
							type="checkbox"
							checked={complete}
							onChange={e => setComplete(e.target.checked)}
						/>
						I confirmed all three months&apos; sources and actual BIR payments, including any nil
						activity. Unsupported exempt/zero-tax income must be resolved before confirming
						completeness.
					</label>
					{(error || state.error) && (
						<p role="alert" className="text-destructive text-sm">
							{error || state.error?.message}
						</p>
					)}
					<div className="flex flex-wrap justify-end gap-2">
						<Button
							variant="outline"
							disabled={busy}
							onClick={() => void run(() => generate(true))}
						>
							Prepare manual draft
						</Button>
						<Button disabled={busy || !complete} onClick={() => void run(() => generate())}>
							Generate from system data
						</Button>
					</div>
				</DialogContent>
			</Dialog>
			<Dialog open={register} onOpenChange={setRegister}>
				<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
					<DialogHeader>
						<DialogTitle>Quarterly withholding sources</DialogTitle>
						<DialogDescription>
							Review the destination and eligibility of posted withholding events. Monthly snapshots
							remain unchanged.
						</DialogDescription>
					</DialogHeader>
					{periods}
					<Link href="/accounting/bir-forms/0619-f" className="text-primary underline">
						Open the withholding register to add rules and posted source events
					</Link>
					{(error || state.error) && (
						<p role="alert" className="text-destructive text-sm">
							{error || state.error?.message}
						</p>
					)}
					<div className="overflow-x-auto">
						<table className="w-full text-sm">
							<thead>
								<tr>
									{["Event", "Date", "Payee", "Base", "Tax", "Quarterly destination"].map(h => (
										<th className="p-2 text-left" key={h}>
											{h}
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								{state.data?.events.map(e => {
									const snapshot = e.snapshot as Record<string, unknown>,
										payee = snapshot.payee as Record<string, unknown>,
										route = state.data.reviews.find(r => r.eventId === e.id)
									return (
										<tr key={String(e.id)} className="border-t">
											<td className="p-2">{String(e.id)}</td>
											<td>{String(e.recognitionDate)}</td>
											<td>{String(payee.name)}</td>
											<td>{String(e.taxBase)}</td>
											<td>{String(e.taxWithheld)}</td>
											<td>{route ? String(route.destination) : "Needs review"}</td>
										</tr>
									)
								})}
							</tbody>
						</table>
					</div>
					<form
						className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2"
						onSubmit={e =>
							submit(e, async values => {
								const payload = Object.fromEntries(values)
								await review.mutateAsync({
									...payload,
									eventId: Number(reviewEvent),
									treatment,
									reviewed: true,
								} as V1Inputs["birForms"]["fqReview"])
								setReviewEvent("")
							})
						}
					>
						<h3 className="font-semibold sm:col-span-2">Review an event</h3>
						<label className="grid gap-1 text-sm">
							Source event
							<select
								aria-label="Source event"
								className={inputClass}
								value={reviewEvent}
								onChange={e => setReviewEvent(e.target.value)}
								required
							>
								<option value="">Choose event</option>
								{state.data?.events
									.filter(e => !state.data.reviews.some(r => r.eventId === e.id))
									.map(e => (
										<option key={String(e.id)} value={String(e.id)}>
											Event {String(e.id)} · {String(e.recognitionDate)} · PHP{" "}
											{String(e.taxWithheld)}
										</option>
									))}
							</select>
						</label>
						<label className="grid gap-1 text-sm">
							Quarterly destination
							<select className={inputClass} name="destination" aria-label="Quarterly destination">
								<option>1601-FQ</option>
								<option>1602Q</option>
								<option>1603Q</option>
							</select>
						</label>
						<label className="grid gap-1 text-sm">
							Tax treatment
							<select
								aria-label="Tax treatment"
								className={inputClass}
								value={treatment}
								onChange={e => setTreatment(e.target.value as typeof treatment)}
							>
								<option value="regular">Regular rate</option>
								<option value="treaty">Treaty rate</option>
							</select>
						</label>
						<Field name="legalBasis" label="Reviewed legal basis" />
						<Field name="evidenceReference" label="Source / contract evidence reference" />
						<Field name="validFrom" label="Evidence valid from" type="date" />
						<Field name="validTo" label="Evidence valid through" type="date" />
						{treatment === "treaty" && (
							<>
								<Field name="country" label="Treaty country code (e.g. US)" />
								<Field name="treatyArticle" label="Treaty article and rate basis" />
								<Field name="residencyEvidence" label="Tax residency / application evidence" />
								<Field
									name="eligibilityEvidence"
									label="Eligibility and beneficial ownership evidence"
								/>
								<label className="grid gap-1 text-sm">
									BIR confirmation status
									<select
										className={inputClass}
										name="confirmationStatus"
										aria-label="BIR confirmation status"
									>
										<option value="pending">Pending confirmation</option>
										<option value="confirmed">Confirmed with supporting evidence</option>
									</select>
								</label>
							</>
						)}
						<label className="flex gap-2 text-sm sm:col-span-2">
							<input type="checkbox" required />I reviewed the destination, rate and payee
							eligibility for this income event.
						</label>
						<Button disabled={busy || !reviewEvent} type="submit">
							Save quarterly review
						</Button>
					</form>
					<form
						className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2"
						onSubmit={e =>
							submit(e, async values => {
								const payload = Object.fromEntries(values)
								await remittance.mutateAsync({
									...payload,
									formId: Number(payload.formId),
									journalLineId: Number(payload.journalLineId),
									reviewed: true,
								} as V1Inputs["birForms"]["fwtRemittance"])
							})
						}
					>
						<h3 className="font-semibold sm:col-span-2">Record verified BIR remittance</h3>
						<p className="text-muted-foreground text-sm sm:col-span-2">
							Use a filed return and its basic-tax liability debit. Supplier payments and penalties
							do not qualify.
						</p>
						<label className="grid gap-1 text-sm">
							Filed return
							<select className={inputClass} name="formId" aria-label="Filed return" required>
								<option value="">Choose filed return</option>
								{allForms.data
									?.filter(
										r => r.status === "submitted" && ["0619-F", "1601-FQ"].includes(r.formType)
									)
									.map(r => (
										<option key={r.id} value={r.id}>
											{r.formNumber}
										</option>
									))}
							</select>
						</label>
						<label className="grid gap-1 text-sm">
							Payment month
							<input
								className={inputClass}
								type="month"
								value={paymentMonth}
								onChange={e => setPaymentMonth(e.target.value)}
							/>
						</label>
						<label className="grid gap-1 text-sm">
							Posted basic-tax debit
							<select
								className={inputClass}
								name="journalLineId"
								aria-label="Posted basic-tax debit"
								required
							>
								<option value="">Choose line</option>
								{monthly.data?.lines
									.filter(l => Number(l.debit) > 0)
									.map(l => (
										<option key={l.id} value={l.id}>
											{l.reference} · line {l.id} · {l.debit}
										</option>
									))}
							</select>
						</label>
						<Field name="basicTax" label="Basic tax remitted (PHP)" />
						<Field name="paymentDate" label="Actual BIR payment date" type="date" />
						<Field name="reference" label="BIR payment reference" />
						<Field name="evidenceReference" label="Bank/BIR payment proof reference" />
						<label className="flex gap-2 text-sm sm:col-span-2">
							<input type="checkbox" required />I verified the filed return and actual BIR payment
							evidence.
						</label>
						<Button disabled={busy} type="submit">
							Save BIR remittance
						</Button>
					</form>
				</DialogContent>
			</Dialog>
			<Bir1601FQGeneratedContext.Provider value={form.fqVersion === 1}>
				<Bir1601FQFormModal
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
								books={<FwtBooksReview reviews={form.fqBooks ?? []} />}
								onRefresh={() => createPreview()}
								onReview={() => {
									setEditor(false)
									openGeneration()
								}}
							>
								<label className="grid gap-1 text-sm">
									Year
									<Input
										type="number"
										min={1900}
										max={9999}
										value={year}
										onChange={e => createPreview(e.target.value)}
									/>
								</label>
								<label className="grid gap-1 text-sm">
									Quarter
									<select
										className={inputClass}
										value={quarter}
										onChange={e => createPreview(year, e.target.value as typeof quarter)}
									>
										{["1", "2", "3", "4"].map(q => (
											<option key={q} value={q}>
												Q{q}
											</option>
										))}
									</select>
								</label>
							</FwtAutoFillPanel>
						) : undefined
					}
					onSave={() => void run(saveDraft)}
					onDownload={() => void run(download)}
					isGenerating={busy}
					isSaving={busy}
					readOnly={readOnly}
					previewSource={preview}
					previewError={previewError}
				/>
			</Bir1601FQGeneratedContext.Provider>
		</PsmsModulePage>
	)
}
