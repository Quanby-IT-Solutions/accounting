"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import {
	Cancel01Icon,
	CheckmarkCircle02Icon,
	Download01Icon,
	Eye,
	File01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { toast } from "sonner"

import { afAlphalist, afPeriod, AfReviewSchema } from "@repo/contracts/bir-1604f"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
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
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { useAuth } from "@/services/better-auth/context/auth-provider"
import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"
import { useBirFormsQuery } from "@/features/bir-compliance/api/use-bir-compliance"

import { Bir1604FFormModal, Bir1604FGeneratedContext } from "./1604-f-form-modal"
import {
	calculateSchedule4Total,
	calculateSchedule5Total,
	createBlankBir1604FForm,
	type Bir1604FFormData,
} from "./1604-f-model"
import {
	BIR_1604_F_TEMPLATE_URL,
	buildFilledBir1604F,
	loadBir1604FTemplate,
	pdfBlobFromBytes,
} from "./1604-f-pdf"
import {
	AnnualSourceReview,
	initialAnnualReview,
	type AnnualReviewDraft,
} from "./1604-f-source-review"
import { BirFormRowActions } from "./bir-form-row-actions"
import { FwtAutoFillPanel } from "./fwt-auto-fill-panel"
import { FwtBooksReview } from "./fwt-books-review"
import { useFwtAutoFill } from "./use-fwt-auto-fill"

type RecordRow = V1Outputs["birForms"]["get"]
function download(blob: Blob, filename: string) {
	const url = URL.createObjectURL(blob),
		a = document.createElement("a")
	a.href = url
	a.download = filename
	a.click()
	setTimeout(() => URL.revokeObjectURL(url), 1000)
}
const formValue = (row: RecordRow) =>
	({ ...createBlankBir1604FForm(), ...row.formData }) as Bir1604FFormData
export function Bir1604FWorkspace() {
	const [year, setYear] = useState(() => createBlankBir1604FForm().year),
		[original, setOriginal] = useState("")
	const [generation, setGeneration] = useState(false),
		[editor, setEditor] = useState(false)
	const [review, setReview] = useState<AnnualReviewDraft | null>(null)
	const [record, setRecord] = useState<RecordRow | null>(null),
		[sourceRecord, setSourceRecord] = useState<RecordRow | null>(null)
	const [form, setForm] = useState(createBlankBir1604FForm),
		[error, setError] = useState("")
	const [busy, setBusy] = useState(false),
		[search, setSearch] = useState(""),
		[filter, setFilter] = useState("all")
	const [template, setTemplate] = useState<ArrayBuffer | null>(null)
	const [blankPreview, setBlankPreview] = useState("")
	const [preview, setPreview] = useState<{ signature: string; url: string } | null>(null)
	const [previewError, setPreviewError] = useState<string | null>(null)
	const [templateRevision, setTemplateRevision] = useState(0)
	const formSignature = useMemo(() => JSON.stringify(form), [form])
	const { session } = useAuth(),
		actor = session?.user?.id
	const forms = useBirFormsQuery({ formType: "1604-F" })
	const options = orpc.birForms.afState.queryOptions({ input: { year: Number(year) || 2026 } })
	const state = useQuery({
		...options,
		queryKey: [...options.queryKey, actor],
		enabled: generation && /^\d{4}$/.test(year) && !!actor,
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
	const readOnly = !!record && !["draft", "generated"].includes(record.status)
	const autoFill = useFwtAutoFill<Bir1604FFormData>(input => prefill.mutateAsync(input), setForm)
	function createPreview(nextYear = year) {
		setYear(nextYear)
		setOriginal("")
		setReview(null)
		setRecord(null)
		setPreview(null)
		setPreviewError(null)
		setEditor(true)
		void autoFill.load({ ...createBlankBir1604FForm(), year: nextYear }, () => {
			const period = afPeriod(nextYear)
			return { formType: "1604-F", periodStart: period.start, periodEnd: period.end }
		})
	}
	const records = (forms.data ?? []).filter(
		r =>
			(filter === "all" || r.status === filter) &&
			`${r.formNumber} ${r.taxpayerName} ${r.filingYear}`
				.toLowerCase()
				.includes(search.toLowerCase())
	)
	useEffect(() => {
		if (generation && state.data && !review) setReview(initialAnnualReview(state.data))
	}, [generation, state.data, review])
	useEffect(() => {
		if (!editor) return
		const controller = new AbortController()
		let url = ""
		setTemplate(null)
		setBlankPreview("")
		setPreview(null)
		setPreviewError(null)
		void loadBir1604FTemplate(controller.signal)
			.then(bytes => {
				if (controller.signal.aborted) return
				url = URL.createObjectURL(pdfBlobFromBytes(new Uint8Array(bytes)))
				setTemplate(bytes)
				setBlankPreview(url)
			})
			.catch(cause => {
				if (!controller.signal.aborted)
					setPreviewError(
						cause instanceof Error
							? cause.message
							: "Unable to load the official PDF. Reload the preview and try again."
					)
			})
		return () => {
			controller.abort()
			if (url) URL.revokeObjectURL(url)
		}
	}, [editor, templateRevision])
	useEffect(() => {
		if (!editor || !template) return
		let cancelled = false,
			url: string | undefined
		const timer = setTimeout(
			() =>
				void buildFilledBir1604F(form, template)
					.then(bytes => {
						if (cancelled) return
						url = URL.createObjectURL(pdfBlobFromBytes(bytes))
						setPreview({ signature: formSignature, url })
						setPreviewError(null)
					})
					.catch(e => {
						if (!cancelled) {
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
	}, [editor, form, formSignature, template])
	async function run(action: () => Promise<unknown>) {
		if (busy) return
		setBusy(true)
		setError("")
		try {
			await action()
		} catch (e) {
			const message = e instanceof Error ? e.message : "Unable to complete this action."
			setError(message)
			toast.error(message)
		} finally {
			setBusy(false)
		}
	}
	function openGeneration(row?: RecordRow) {
		setRecord(row ?? null)
		setError("")
		if (row) {
			setYear(String(row.formData.year))
			setOriginal(String(row.formData.originalFormId ?? ""))
			setReview(
				row.formData.afReview
					? {
							...(row.formData.afReview as AnnualReviewDraft),
							completenessConfirmed: false,
							remittancePresentationConfirmed: false,
						}
					: null
			)
		} else {
			setOriginal("")
			setReview(null)
		}
		setGeneration(true)
	}
	async function generate(manual = false) {
		const period = afPeriod(year)
		const result = await prefill.mutateAsync({
			formType: "1604-F",
			periodStart: period.start,
			periodEnd: period.end,
			originalFormId: original ? Number(original) : undefined,
			afReview: manual ? undefined : AfReviewSchema.parse(review),
		})
		if (!manual && !result.supported)
			throw new Error(result.reason ?? "Annual sources are not ready.")
		const existing = manual
			? null
			: (forms.data?.find(
					r =>
						r.status !== "voided" &&
						r.formData.afVersion === 1 &&
						r.formData.year === year &&
						Number(r.formData.originalFormId ?? 0) === Number(original || 0)
				) ?? null)
		if (existing && !["draft", "generated"].includes(existing.status))
			throw new Error(
				"This annual return is already reviewed/filed. Open it or prepare an amendment from the filed original."
			)
		setRecord(existing)
		autoFill.reset()
		setForm({
			...createBlankBir1604FForm(),
			...(!manual && autoFill.active ? form : {}),
			...existing?.formData,
			...result.formData,
			autoFillPreview: false,
			year,
			tin: String(result.formData.tin ?? result.formData.taxpayerTin ?? ""),
			withholdingAgentName: String(
				result.formData.withholdingAgentName ?? result.formData.taxpayerName ?? ""
			),
			filingDetailsConfirmed: false,
		} as Bir1604FFormData)
		setGeneration(false)
		setEditor(true)
	}
	async function saveDraft() {
		if (autoFill.active) throw new Error("Review the automatically filled sources before saving.")
		const p = afPeriod(form.year)
		const saved = await save.mutateAsync({
			id: record?.id,
			formType: "1604-F",
			formVersion: "January 2018",
			filingYear: Number(form.year),
			periodStart: p.start,
			periodEnd: p.end,
			status: form.afVersion === 1 ? "generated" : "draft",
			formData: form,
			templatePath: BIR_1604_F_TEMPLATE_URL,
		})
		setRecord(saved)
		setForm(formValue(saved))
		await forms.refetch()
		toast.success("1604-F draft saved.", { position: "top-center", id: "annual-draft-saved" })
		return saved
	}
	async function pdf() {
		const saved = readOnly ? record! : await saveDraft()
		if (saved.formData.afVersion === 1) await verify.mutateAsync({ id: saved.id, format: "json" })
		download(
			pdfBlobFromBytes(await buildFilledBir1604F(formValue(saved), template ?? undefined)),
			`${saved.formNumber}-review.pdf`
		)
	}
	async function alphalist(row: RecordRow) {
		await verify.mutateAsync({ id: row.id, format: "json" })
		const file = afAlphalist(row.formData)
		download(new Blob([file.content], { type: "text/plain;charset=utf-8" }), file.fileName)
		toast.info(
			"Annual file prepared. Validate it in the applicable BIR Alphalist module before submission."
		)
	}
	async function advance(row: RecordRow) {
		const next =
			row.status === "generated"
				? "reviewed"
				: row.status === "reviewed"
					? "finalized"
					: "submitted"
		let annualFilingEvidence: V1Inputs["birForms"]["setStatus"]["annualFilingEvidence"]
		if (next === "submitted") {
			const validationReference = window.prompt(
				"Enter the successful BIR alphalist validation reference for this return."
			)
			if (!validationReference) return
			const filingAcknowledgement = window.prompt(
				"Enter the actual BIR return and alphalist submission acknowledgement. This records an existing filing; it does not submit the return."
			)
			if (!filingAcknowledgement) return
			annualFilingEvidence = { validationReference, filingAcknowledgement }
		}
		await status.mutateAsync({ id: row.id, status: next, annualFilingEvidence })
		await forms.refetch()
	}
	return (
		<PsmsModulePage
			title="BIR Form 1604-F"
			description="Annual Information Return of Income Payments Subjected to Final Withholding Taxes"
			breadcrumbs={[
				{ label: "Accounting", href: "/accounting" },
				{ label: "BIR Forms", href: "/accounting/bir-forms" },
				{ label: "1604-F" },
			]}
		>
			<div className="space-y-4">
				<div className="flex flex-wrap items-center justify-between gap-3">
					<div className="flex gap-2">
						<Input
							aria-label="Search annual returns"
							placeholder="Search returns"
							value={search}
							onChange={e => setSearch(e.target.value)}
						/>
						<select
							aria-label="Annual return status"
							className="rounded border px-2 text-sm"
							value={filter}
							onChange={e => setFilter(e.target.value)}
						>
							<option value="all">All statuses</option>
							{["draft", "generated", "reviewed", "finalized", "submitted", "voided"].map(s => (
								<option key={s}>{s}</option>
							))}
						</select>
					</div>
					<Button onClick={() => createPreview()}>Create BIR Form</Button>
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
								{["Form number", "Taxpayer", "Year", "Tax withheld", "Status", "Actions"].map(h => (
									<th className="p-3" key={h}>
										{h}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{records.map(row => (
								<tr key={row.id} className="border-b">
									<td className="p-3">{row.formNumber}</td>
									<td className="p-3">{row.taxpayerName}</td>
									<td className="p-3">{row.filingYear}</td>
									<td className="p-3">
										{(
											calculateSchedule4Total(formValue(row)) +
											calculateSchedule5Total(formValue(row))
										).toLocaleString("en-PH", { minimumFractionDigits: 2 })}
									</td>
									<td className="p-3">{row.status}</td>
									<td className="p-3">
										<BirFormRowActions formNumber={row.formNumber}>
											<DropdownMenuItem
												onClick={() => {
													setRecord(row)
													autoFill.reset()
													setForm(formValue(row))
													setEditor(true)
												}}
											>
												<HugeiconsIcon icon={Eye} className="mr-2 h-4 w-4" aria-hidden="true" />
												Open
											</DropdownMenuItem>
											{["draft", "generated"].includes(row.status) && (
												<DropdownMenuItem onClick={() => openGeneration(row)}>
													<HugeiconsIcon
														icon={File01Icon}
														className="mr-2 h-4 w-4"
														aria-hidden="true"
													/>
													Annual source review
												</DropdownMenuItem>
											)}
											{["draft", "generated", "reviewed", "finalized"].includes(row.status) && (
												<DropdownMenuItem
													variant="destructive"
													disabled={busy}
													onClick={() => {
														if (
															window.confirm(
																"Void this unfiled return? Its history will remain available, and you can generate a replacement from updated sources."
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
											{row.formData.afVersion === 1 && (
												<>
													<DropdownMenuItem onClick={() => setSourceRecord(row)}>
														<HugeiconsIcon
															icon={File01Icon}
															className="mr-2 h-4 w-4"
															aria-hidden="true"
														/>
														Sources
													</DropdownMenuItem>
													<DropdownMenuItem
														disabled={busy}
														onClick={() => void run(() => alphalist(row))}
													>
														<HugeiconsIcon
															icon={Download01Icon}
															className="mr-2 h-4 w-4"
															aria-hidden="true"
														/>
														Alphalist file
													</DropdownMenuItem>
												</>
											)}
											{row.formData.afVersion === 1 &&
												["generated", "reviewed", "finalized"].includes(row.status) && (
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
															? "Review"
															: row.status === "reviewed"
																? "Finalize"
																: "Record filing"}
													</DropdownMenuItem>
												)}
										</BirFormRowActions>
									</td>
								</tr>
							))}
							{!records.length && (
								<tr>
									<td className="text-muted-foreground p-6 text-center" colSpan={6}>
										{forms.isLoading ? "Loading returns..." : "No annual returns yet."}
									</td>
								</tr>
							)}
						</tbody>
					</table>
				</RecordTableViewport>
			</div>
			<Dialog open={generation} onOpenChange={v => !busy && setGeneration(v)}>
				<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
					<DialogHeader>
						<DialogTitle>Create BIR Form 1604-F</DialogTitle>
						<DialogDescription>
							Review annual source coverage, then generate the return from posted withholding
							records.
						</DialogDescription>
					</DialogHeader>
					<div className="grid gap-3 sm:grid-cols-2">
						<label className="grid gap-1 text-sm">
							Calendar year
							<Input
								aria-label="Annual reporting year"
								value={year}
								maxLength={4}
								onChange={e => {
									setYear(e.target.value)
									setReview(null)
								}}
							/>
						</label>
						<label className="grid gap-1 text-sm">
							Amend filed return
							<select
								className="h-9 rounded border px-2"
								aria-label="Original annual return"
								value={original}
								onChange={e => setOriginal(e.target.value)}
							>
								<option value="">Original return</option>
								{forms.data
									?.filter(
										r =>
											r.status === "submitted" &&
											r.filingYear === Number(year) &&
											r.formData.afVersion === 1
									)
									.map(r => (
										<option key={r.id} value={r.id}>
											{r.formNumber}
										</option>
									))}
							</select>
						</label>
					</div>
					<div className="flex flex-wrap gap-3 text-sm underline">
						<Link href="/accounting/bir-forms/0619-f">Withholding register</Link>
						<Link href="/accounting/bir-forms/1601-fq">Quarterly returns</Link>
						<Link href="/accounting/general-journal">General Journal</Link>
						<Link href="/accounting/general-ledger">General Ledger</Link>
					</div>
					{state.isLoading && <p>Loading annual source records...</p>}
					{state.error && <p role="alert">{state.error.message}</p>}
					<FwtBooksReview reviews={state.data?.books ? [state.data.books] : []} />
					{state.data && review && (
						<AnnualSourceReview
							state={state.data}
							value={review}
							onChange={setReview}
							onError={setError}
						/>
					)}
					{error && (
						<p role="alert" className="text-destructive text-sm">
							{error}
						</p>
					)}
					<div className="flex flex-wrap justify-end gap-2">
						<Button
							variant="outline"
							disabled={busy || state.isFetching}
							onClick={() =>
								void run(async () => {
									const next = await state.refetch()
									if (next.data) setReview(initialAnnualReview(next.data))
								})
							}
						>
							Reload source review
						</Button>
						<Button
							variant="outline"
							disabled={busy}
							onClick={() => void run(() => generate(true))}
						>
							Create manual draft
						</Button>
						<Button
							disabled={
								busy ||
								!review?.completenessConfirmed ||
								!review.remittancePresentationConfirmed ||
								!!state.error
							}
							onClick={() => void run(() => generate())}
						>
							{busy ? "Checking sources..." : "Generate from system data"}
						</Button>
					</div>
				</DialogContent>
			</Dialog>
			<Bir1604FGeneratedContext.Provider value={form.afVersion === 1}>
				<Bir1604FFormModal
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
								books={<FwtBooksReview reviews={form.afBooks ? [form.afBooks] : []} />}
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
							</FwtAutoFillPanel>
						) : undefined
					}
					onSave={() => void run(saveDraft)}
					onDownload={() => void run(pdf)}
					isGenerating={busy}
					isSaving={busy}
					readOnly={readOnly}
					previewSource={preview?.signature === formSignature ? preview.url : blankPreview}
					blankPreviewSource={blankPreview}
					previewError={previewError}
					onReloadPreview={() => {
						setPreview(null)
						setTemplateRevision(value => value + 1)
					}}
				/>
			</Bir1604FGeneratedContext.Provider>
			<Dialog open={!!sourceRecord} onOpenChange={v => !v && setSourceRecord(null)}>
				<DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-6xl">
					<DialogHeader className="border-b px-5 py-5 pr-12 sm:px-6 sm:pr-12">
						<DialogTitle className="flex items-center gap-2 text-base font-semibold">
							<HugeiconsIcon
								icon={File01Icon}
								className="text-primary size-5 shrink-0"
								aria-hidden="true"
							/>
							Annual source reconciliation
						</DialogTitle>
						<DialogDescription className="break-words">
							{sourceRecord?.formNumber}
						</DialogDescription>
					</DialogHeader>
					{sourceRecord && (
						<>
							<div className="min-h-0 space-y-6 overflow-y-auto overscroll-contain p-5 sm:p-6">
								<section aria-label="Source records" className="space-y-3">
									<div className="flex flex-wrap items-center justify-between gap-2">
										<h3 className="font-semibold">
											Source records{" "}
											<span className="text-muted-foreground ml-1 font-normal">
												({formValue(sourceRecord).afIncome?.length ?? 0})
											</span>
										</h3>
										<span className="text-muted-foreground text-xs">Amounts in PHP</span>
									</div>
									<div className="overflow-hidden rounded-lg border">
										<RecordTableViewport sizing="natural" label="Annual source records">
											<table className="w-full min-w-[900px] text-sm">
												<thead className="bg-muted/60 text-muted-foreground">
													<tr>
														{["Source", "Date", "Payee", "Stream", "ATC", "Income", "Tax"].map(
															h => (
																<th
																	key={h}
																	scope="col"
																	className={`whitespace-nowrap px-4 py-3 font-medium ${h === "Income" || h === "Tax" ? "text-right" : "text-left"}`}
																>
																	{h}
																</th>
															)
														)}
													</tr>
												</thead>
												<tbody className="divide-y">
													{formValue(sourceRecord).afIncome?.map(r => (
														<tr key={r.key} className="hover:bg-muted/30 transition-colors">
															<td className="max-w-72 px-4 py-3 align-top">
																<div className="break-words font-medium">
																	{r.evidenceReference || r.key}
																</div>
																<div className="text-muted-foreground mt-1 text-xs">{r.key}</div>
															</td>
															<td className="whitespace-nowrap px-4 py-3 align-top">{r.date}</td>
															<td className="max-w-60 break-words px-4 py-3 align-top">
																{r.payee.registeredName ||
																	`${r.payee.lastName} ${r.payee.firstName}`}
															</td>
															<td className="whitespace-nowrap px-4 py-3 align-top">
																<span className="bg-muted inline-flex rounded-md px-2 py-0.5 text-xs font-medium">
																	{r.stream}
																</span>
															</td>
															<td className="whitespace-nowrap px-4 py-3 align-top">{r.atc}</td>
															<td className="whitespace-nowrap px-4 py-3 text-right align-top tabular-nums">
																{Number(r.base).toLocaleString("en-PH", {
																	minimumFractionDigits: 2,
																	maximumFractionDigits: 2,
																})}
															</td>
															<td className="whitespace-nowrap px-4 py-3 text-right align-top font-medium tabular-nums">
																{Number(r.tax).toLocaleString("en-PH", {
																	minimumFractionDigits: 2,
																	maximumFractionDigits: 2,
																})}
															</td>
														</tr>
													))}
													{!formValue(sourceRecord).afIncome?.length && (
														<tr>
															<td
																colSpan={7}
																className="text-muted-foreground px-4 py-10 text-center"
															>
																No source records available for this return.
															</td>
														</tr>
													)}
												</tbody>
											</table>
										</RecordTableViewport>
									</div>
								</section>
								{!!formValue(sourceRecord).afReconciliation?.length && (
									<section aria-label="Quarterly reconciliation" className="space-y-3">
										<h3 className="font-semibold">Quarterly reconciliation</h3>
										<div className="grid gap-3 sm:grid-cols-2">
											{formValue(sourceRecord).afReconciliation?.map(r => (
												<div
													key={`${r.stream}/${r.quarter}`}
													className="space-y-3 rounded-lg border p-4"
												>
													<div className="flex items-center justify-between gap-2">
														<span className="font-medium">{r.stream}</span>
														<span className="text-muted-foreground text-xs">
															Quarter {r.quarter}
														</span>
													</div>
													<dl className="grid grid-cols-3 gap-3 text-sm">
														{[
															{ label: "Tax", value: r.tax },
															{ label: "Remitted", value: r.basic },
															{ label: "Difference", value: r.difference },
														].map(({ label, value }) => (
															<div key={label}>
																<dt className="text-muted-foreground text-xs">{label}</dt>
																<dd className="mt-1 break-words font-medium tabular-nums">
																	{Number(value).toLocaleString("en-PH", {
																		minimumFractionDigits: 2,
																		maximumFractionDigits: 2,
																	})}
																</dd>
															</div>
														))}
													</dl>
													{r.explanation && (
														<p className="text-muted-foreground break-words border-t pt-3 text-xs leading-relaxed">
															{r.explanation}
														</p>
													)}
												</div>
											))}
										</div>
									</section>
								)}
							</div>
							<DialogFooter className="px-5 sm:px-6">
								<Button variant="outline" onClick={() => setSourceRecord(null)}>
									Close
								</Button>
								<Button
									onClick={() =>
										download(
											new Blob([JSON.stringify(sourceRecord, null, 2)], {
												type: "application/json",
											}),
											`${sourceRecord.formNumber}-source-workpaper.json`
										)
									}
								>
									<HugeiconsIcon icon={Download01Icon} className="size-4" aria-hidden="true" />
									Download source workpaper
								</Button>
							</DialogFooter>
						</>
					)}
				</DialogContent>
			</Dialog>
		</PsmsModulePage>
	)
}
