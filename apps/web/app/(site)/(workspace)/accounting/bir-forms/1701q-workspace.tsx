"use client"

import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import { useAuth } from "@/services/better-auth/context/auth-provider"
import { getBirFormCatalogEntry } from "@/features/accounting-fmis/bir-form-catalog"
import type { BirFormRecord } from "@/features/bir-compliance/api/use-bir-compliance"
import { useBirFormWorkspace } from "@/features/bir-compliance/api/use-bir-form-workspace"
import { Bir1701QDeadlines } from "@/features/bir-compliance/components/bir-1701q-deadlines"
import {
	create1701QPeriod,
	latestCompleted1701QPeriod,
	parse1701QYear,
} from "@/features/bir-compliance/lib/1701q-period"
import { hasInvalidDraftFields } from "@/features/bir-compliance/lib/form-draft"

import { useSetupProgress } from "../components/setup-onboarding-context"
import { Bir1701QFormModal } from "./1701q-form-modal"
import {
	calculateAggregatePayable,
	createBlankBir1701QForm,
	formatWhole,
	validateBir1701QForm,
	type Bir1701QFormData,
	type Quarter,
} from "./1701q-model"
import {
	BIR_1701Q_TEMPLATE_URL,
	buildBlankBir1701Q,
	buildFilledBir1701Q,
	loadBir1701QTemplate,
	pdf1701QBlobFromBytes,
} from "./1701q-pdf"

const QUARTERS = ["first", "second", "third"] as const
const STATUS_LABELS: Record<string, string> = {
	draft: "Draft",
	generated: "Generated",
	reviewed: "Reviewed",
	finalized: "Finalized",
	submitted: "Filed",
	voided: "Voided",
}

/** Preserve saved nested values without filling financial fields from sample data. */
export function hydrateBir1701Q(value: Record<string, unknown>): Bir1701QFormData {
	const blank = createBlankBir1701QForm()
	const result = { ...blank, ...value } as Bir1701QFormData
	for (const key of [
		"taxpayer",
		"spouse",
		"taxpayerGraduated",
		"spouseGraduated",
		"taxpayerEightPercent",
		"spouseEightPercent",
		"taxpayerCredits",
		"spouseCredits",
		"taxpayerPenalties",
		"spousePenalties",
	] as const) {
		Object.assign(result, {
			[key]: {
				...blank[key],
				...(value[key] && typeof value[key] === "object" && !Array.isArray(value[key])
					? value[key]
					: {}),
			},
		})
	}
	result.year = typeof value.year === "string" ? value.year : ""
	result.quarter = (typeof value.quarter === "string" ? value.quarter : "") as Quarter
	result.paymentRows = Array.isArray(value.paymentRows)
		? (value.paymentRows as Bir1701QFormData["paymentRows"])
		: blank.paymentRows
	return result
}

export function reset1701QPeriod(current: Bir1701QFormData, year: string, quarter: Quarter) {
	return {
		...createBlankBir1701QForm(),
		year,
		quarter,
		taxpayer: { ...current.taxpayer },
		spouse: { ...current.spouse },
		signatoryName: current.signatoryName,
		authorizedRepresentativeTin: current.authorizedRepresentativeTin,
	}
}

export function Bir1701QWorkspace() {
	const meta = getBirFormCatalogEntry("1701q")
	const { state } = useSetupProgress()
	const { session } = useAuth()
	const scope = `${state.companyId ?? ""}:${session?.user?.id ?? ""}`
	const modalScope = useRef(scope)
	const { persistDraft, prefillMutation, persistedRecords, recordsQuery, isSaving } =
		useBirFormWorkspace("1701Q", true)
	const [form, setForm] = useState(createBlankBir1701QForm)
	const currentForm = useRef(form)
	const [open, setOpen] = useState(false)
	const [editingId, setEditingId] = useState<number | null>(null)
	const [search, setSearch] = useState("")
	const [status, setStatus] = useState("all")
	const [locality, setLocality] = useState("")
	const [identityLoading, setIdentityLoading] = useState(false)
	const [identityError, setIdentityError] = useState<string | null>(null)
	const identityRequest = useRef(0)
	const outputInFlight = useRef(false)
	const [generating, setGenerating] = useState(false)
	const [template, setTemplate] = useState<ArrayBuffer | null>(null)
	const [blankPreview, setBlankPreview] = useState("")
	const [preview, setPreview] = useState("")
	const [templateError, setTemplateError] = useState<string | null>(null)
	const [previewError, setPreviewError] = useState<string | null>(null)
	const [templateRetry, setTemplateRetry] = useState(0)
	const scopedRecords = persistedRecords.filter(
		record => record.formType === "1701Q" && record.companyId === state.companyId
	)
	const editing = scopedRecords.find(record => record.id === editingId)
	const readOnly = Boolean(
		editingId && (!editing || !["draft", "generated"].includes(editing.status))
	)
	const year = parse1701QYear(form.year)
	const quarterIndex = QUARTERS.indexOf(form.quarter)
	const period =
		year !== null && quarterIndex >= 0 ? create1701QPeriod(year, quarterIndex + 1) : null
	const periodMismatch = Boolean(
		editing &&
		period &&
		((editing.periodStart && editing.periodStart !== period.periodStart) ||
			(editing.periodEnd && editing.periodEnd !== period.periodEnd))
	)
	const records = scopedRecords.filter(record => {
		if (status !== "all" && record.status !== status) return false
		return `${record.formNumber} ${JSON.stringify(record.formData)}`
			.toLowerCase()
			.includes(search.trim().toLowerCase())
	})

	function update(next: Bir1701QFormData) {
		currentForm.current = next
		setForm(next)
	}

	useEffect(() => {
		if (modalScope.current === scope) return
		modalScope.current = scope
		identityRequest.current++
		setOpen(false)
		setEditingId(null)
		setIdentityLoading(false)
		setIdentityError(null)
		setSearch("")
		setStatus("all")
		setLocality("")
		const blank = createBlankBir1701QForm()
		currentForm.current = blank
		setForm(blank)
	}, [scope])

	useEffect(() => {
		const controller = new AbortController()
		let active = true,
			url = ""
		setTemplate(null)
		setBlankPreview("")
		setPreview("")
		setTemplateError(null)
		setPreviewError(null)
		void loadBir1701QTemplate(controller.signal)
			.then(async bytes => {
				const blank = await buildBlankBir1701Q(bytes)
				if (!active) return
				url = URL.createObjectURL(pdf1701QBlobFromBytes(blank))
				setTemplate(bytes)
				setBlankPreview(url)
				setPreview(url)
			})
			.catch(error => {
				if (active)
					setTemplateError(
						error instanceof Error
							? error.message
							: "Unable to load the PDF template. Reload the preview."
					)
			})
		return () => {
			active = false
			controller.abort()
			if (url) URL.revokeObjectURL(url)
		}
	}, [templateRetry])

	useEffect(() => {
		if (!open || !template || !blankPreview) return
		if (hasInvalidDraftFields(form, validateBir1701QForm(form)) || periodMismatch) {
			setPreview(blankPreview)
			setPreviewError(null)
			return
		}
		let active = true,
			url = ""
		const timer = window.setTimeout(() => {
			void buildFilledBir1701Q(form, template)
				.then(bytes => {
					if (!active) return
					url = URL.createObjectURL(pdf1701QBlobFromBytes(bytes))
					setPreview(url)
					setPreviewError(null)
				})
				.catch(error => {
					if (active) {
						setPreview(blankPreview)
						setPreviewError(
							error instanceof Error ? error.message : "Preview failed. Reload the PDF preview."
						)
					}
				})
		}, 180)
		return () => {
			active = false
			window.clearTimeout(timer)
			if (url) URL.revokeObjectURL(url)
		}
	}, [open, form, template, blankPreview, periodMismatch])

	async function loadIdentity(initial: Bir1701QFormData) {
		const request = ++identityRequest.current
		const parsed = parse1701QYear(initial.year)
		const quarter = QUARTERS.indexOf(initial.quarter)
		if (parsed === null || quarter < 0) return
		const selected = create1701QPeriod(parsed, quarter + 1)
		setIdentityLoading(true)
		setIdentityError(null)
		try {
			const result = await prefillMutation.mutateAsync({
				formType: "1701Q",
				periodStart: selected.periodStart,
				periodEnd: selected.periodEnd,
			})
			if (identityRequest.current !== request) return
			const taxpayer = { ...currentForm.current.taxpayer }
			const fields = {
				tin: "taxpayerTin",
				name: "taxpayerName",
				registeredAddress: "registeredAddress",
				zipCode: "zipCode",
				emailAddress: "emailAddress",
				rdoCode: "rdoCode",
			} as const
			for (const [key, source] of Object.entries(fields) as Array<
				[keyof typeof fields, (typeof fields)[keyof typeof fields]]
			>) {
				const value = result.formData[source]
				if (
					typeof value === "string" &&
					!initial.taxpayer[key].trim() &&
					taxpayer[key] === initial.taxpayer[key]
				)
					taxpayer[key] = value
			}
			update({ ...currentForm.current, taxpayer })
		} catch (error) {
			if (identityRequest.current === request)
				setIdentityError(
					error instanceof Error
						? error.message
						: "Company details could not be loaded. Enter them manually or retry."
				)
		} finally {
			if (identityRequest.current === request) setIdentityLoading(false)
		}
	}

	function create() {
		identityRequest.current++
		const selected = latestCompleted1701QPeriod()
		const next = {
			...createBlankBir1701QForm(),
			year: String(selected.year),
			quarter: QUARTERS[selected.quarter - 1]!,
		}
		update(next)
		setEditingId(null)
		setPreview(blankPreview)
		setPreviewError(null)
		setOpen(true)
		void loadIdentity(next)
	}
	function edit(record: BirFormRecord) {
		identityRequest.current++
		setIdentityLoading(false)
		setIdentityError(null)
		setEditingId(record.id)
		update(hydrateBir1701Q(structuredClone(record.formData)))
		setPreview(blankPreview)
		setPreviewError(null)
		setOpen(true)
	}
	function close(value: boolean) {
		if (isSaving) return
		setOpen(value)
		if (!value) {
			identityRequest.current++
			setIdentityLoading(false)
			setPreview(blankPreview)
			setPreviewError(null)
		}
	}
	function change(next: Bir1701QFormData) {
		if (readOnly || isSaving) return
		if (next.year !== form.year || next.quarter !== form.quarter) {
			if (editingId) return
			identityRequest.current++
			setIdentityLoading(false)
			next = reset1701QPeriod(currentForm.current, next.year, next.quarter)
			setPreview(blankPreview)
			setPreviewError(null)
			update(next)
			void loadIdentity(next)
			return
		}
		update(next)
	}

	async function save() {
		if (isSaving || generating || readOnly || identityLoading) return
		if (!period || periodMismatch || hasInvalidDraftFields(form, validateBir1701QForm(form))) {
			toast.error("Correct the highlighted fields and return period before saving.")
			return
		}
		if (editingId && !editing) {
			toast.error("Reload saved records before editing this return.")
			return
		}
		identityRequest.current++
		const saved = await persistDraft({
			id: editing?.id,
			branchId: editing?.branchId ?? undefined,
			reportRunId: editing?.reportRunId ?? undefined,
			formNumber:
				editing?.formNumber ??
				`BIR-1701Q-${period.year}-Q${period.quarter}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
			filingYear: period.year,
			periodStart: period.periodStart,
			periodEnd: period.periodEnd,
			formData: structuredClone(form) as unknown as Record<string, unknown>,
			templatePath: BIR_1701Q_TEMPLATE_URL,
			status: editing?.status === "generated" ? "generated" : "draft",
		})
		if (saved) {
			toast.success("BIR Form 1701Q draft saved.")
			close(false)
		}
	}
	async function download() {
		if (outputInFlight.current || isSaving || identityLoading || !template) return
		if (!period || periodMismatch || Object.keys(validateBir1701QForm(form)).length) {
			toast.error("Correct the highlighted fields before downloading the filled form.")
			return
		}
		outputInFlight.current = true
		setGenerating(true)
		const outputScope = scope
		try {
			const bytes = await buildFilledBir1701Q(form, template)
			if (modalScope.current !== outputScope) return
			const url = URL.createObjectURL(pdf1701QBlobFromBytes(bytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1701q-${period.year}-q${period.quarter}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			window.setTimeout(() => URL.revokeObjectURL(url), 1000)
			toast.success("Filled 1701Q PDF downloaded. Complete BIR filing separately.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Unable to fill Form 1701Q.")
		} finally {
			outputInFlight.current = false
			setGenerating(false)
		}
	}

	const returnPeriodContent = (
		<div className="mb-5 space-y-4">
			<section aria-label="1701Q return period" className="space-y-3 rounded-xl border p-4">
				<h2 className="font-semibold">Return period</h2>
				<div className="grid gap-3 sm:grid-cols-2">
					<div className="space-y-1.5">
						<Label htmlFor="income-return-year">Year</Label>
						<Input
							id="income-return-year"
							inputMode="numeric"
							maxLength={4}
							value={form.year}
							disabled={Boolean(editingId) || isSaving || generating}
							onChange={event =>
								change({ ...form, year: event.target.value.replace(/\D/g, "").slice(0, 4) })
							}
						/>
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="income-return-quarter">Quarter</Label>
						<select
							id="income-return-quarter"
							aria-label="1701Q return quarter"
							className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
							value={form.quarter}
							disabled={Boolean(editingId) || isSaving || generating}
							onChange={event => change({ ...form, quarter: event.target.value as Quarter })}
						>
							<option value="" disabled>
								Choose a quarter
							</option>
							{QUARTERS.map((quarter, index) => (
								<option key={quarter} value={quarter}>
									Q{index + 1} — {["January to March", "April to June", "July to September"][index]}
								</option>
							))}
						</select>
					</div>
				</div>
				{!editingId && (
					<Button
						type="button"
						variant="outline"
						disabled={isSaving || generating}
						onClick={() => {
							const latest = latestCompleted1701QPeriod()
							change({ ...form, year: String(latest.year), quarter: QUARTERS[latest.quarter - 1]! })
						}}
					>
						Latest completed quarter
					</Button>
				)}
				<p className="text-muted-foreground text-sm">
					{period
						? `${period.periodStart} to ${period.periodEnd}.`
						: "Enter a complete year and select Q1, Q2, or Q3."}{" "}
					Q4 is reported through the annual income-tax return.
				</p>
				{!editingId && (
					<p className="text-muted-foreground text-sm">
						Changing the period clears unsaved income, credits, penalties, and payments.
					</p>
				)}
				{period?.isInProgress && (
					<p role="status" className="text-sm">
						This quarter is still in progress. Review the completed quarter before filing.
					</p>
				)}
				{period?.isFuture && (
					<p role="status" className="text-sm">
						This is a future quarter. Amounts are a preparation draft.
					</p>
				)}
				{periodMismatch && (
					<p role="alert" className="text-destructive text-sm">
						The saved dates do not match the printed quarter. Prepare a corrected new draft before
						downloading.
					</p>
				)}
			</section>
			<Bir1701QDeadlines period={period} locality={locality} onLocalityChange={setLocality} />
			<div className="bg-muted/25 space-y-2 rounded-xl border p-4 text-sm">
				<p>
					Review current-quarter income, deductions, previous-quarter cumulative taxable income,
					elections, and credits for the taxpayer and spouse. These amounts are entered manually; a
					2551Q percentage-tax report does not supply individual income tax.
				</p>
				{identityLoading && <p role="status">Loading taxpayer details from Company Profile…</p>}
				{identityError && (
					<div role="alert" className="text-destructive space-y-2">
						<p>{identityError} You can enter taxpayer details manually.</p>
						<Button
							type="button"
							variant="outline"
							disabled={identityLoading || isSaving}
							onClick={() => void loadIdentity(currentForm.current)}
						>
							Retry Company Profile
						</Button>
					</div>
				)}
			</div>
		</div>
	)

	return (
		<PsmsModulePage
			title={meta.title}
			description="Prepare quarterly individual income-tax returns, review filing deadlines, and download the official form."
			breadcrumbs={[
				{ label: "Dashboard", href: "/dashboard" },
				{ label: "Accounting", href: "/accounting" },
				{ label: "BIR Forms", href: "/accounting/bir-forms" },
				{ label: "1701Q" },
			]}
			headerChildren={
				<Button
					onClick={create}
					disabled={recordsQuery.isPending || recordsQuery.isError || isSaving}
				>
					Create BIR Form 1701Q
				</Button>
			}
		>
			<div className="space-y-4">
				<details className="rounded-xl border p-4 text-sm">
					<summary className="cursor-pointer font-semibold">
						How to prepare and use Form 1701Q
					</summary>
					<ol className="mt-3 list-decimal space-y-2 pl-5">
						<li>
							Click Create, choose the year and quarter in the modal, and check your filing
							channel&apos;s deadline and applicable local holidays.
						</li>
						<li>
							Review the Company Profile details. Select the verified tax-rate and deduction
							elections, then enter current-quarter amounts and prior cumulative income once.
						</li>
						<li>
							Review credits, previous payments, penalties, and spouse details where applicable.
							Save a draft, then reopen it to continue.
						</li>
						<li>
							Correct highlighted fields and download the reviewed PDF. Filing and payment through
							BIR are separate steps.
						</li>
					</ol>
				</details>
				<div className="flex flex-wrap gap-4">
					<div className="min-w-64 flex-1 space-y-1.5">
						<Label htmlFor="income-search">Search</Label>
						<Input
							id="income-search"
							placeholder="Search saved 1701Q forms"
							value={search}
							onChange={event => setSearch(event.target.value)}
						/>
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="income-status">Status</Label>
						<select
							id="income-status"
							className="border-input bg-background h-9 rounded-md border px-3 text-sm"
							value={status}
							onChange={event => setStatus(event.target.value)}
						>
							<option value="all">All statuses</option>
							{Object.entries(STATUS_LABELS).map(([value, label]) => (
								<option key={value} value={value}>
									{label}
								</option>
							))}
						</select>
					</div>
				</div>
				{recordsQuery.isError ? (
					<div role="alert" className="space-y-2 rounded-lg border p-4 text-sm">
						<p>Unable to load saved 1701Q forms.</p>
						<Button variant="outline" onClick={() => void recordsQuery.refetch()}>
							Retry saved forms
						</Button>
					</div>
				) : (
					<RecordTableViewport>
						<table className="w-full text-sm">
							<thead>
								<tr className="border-b text-left">
									{[
										"Form No.",
										"Taxpayer",
										"Return period",
										"Amount payable",
										"Status",
										"Action",
									].map(label => (
										<th key={label} className="p-3 font-medium">
											{label}
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								{records.map(record => {
									const data = hydrateBir1701Q(record.formData)
									const quarter = QUARTERS.indexOf(data.quarter) + 1
									return (
										<tr key={record.id} className="border-b">
											<td className="p-3">{record.formNumber}</td>
											<td className="p-3">{data.taxpayer.name || "—"}</td>
											<td className="p-3">
												{data.year && quarter
													? `${data.year} · Q${quarter}`
													: "Review saved period"}
											</td>
											<td className="p-3">
												{parse1701QYear(data.year) !== null && Number(data.year) >= 2018 && quarter
													? `₱${formatWhole(calculateAggregatePayable(data))}`
													: "—"}
											</td>
											<td className="p-3">
												<Badge variant="outline">
													{STATUS_LABELS[record.status] ?? record.status}
												</Badge>
											</td>
											<td className="p-3">
												<RowActionsMenu label={`Actions for ${record.formNumber}`}>
													<Button variant="outline" size="sm" onClick={() => edit(record)}>
														Open form
													</Button>
												</RowActionsMenu>
											</td>
										</tr>
									)
								})}
								{!records.length && (
									<tr>
										<td colSpan={6} className="text-muted-foreground p-5">
											{recordsQuery.isPending
												? "Loading saved forms…"
												: "No saved 1701Q returns match these filters."}
										</td>
									</tr>
								)}
							</tbody>
						</table>
					</RecordTableViewport>
				)}
			</div>
			<Bir1701QFormModal
				open={open && modalScope.current === scope}
				editing={Boolean(editingId)}
				form={form}
				onFormChange={change}
				onOpenChange={close}
				onSave={() => void save()}
				onDownload={() => void download()}
				isGenerating={generating}
				isSaving={isSaving}
				readOnly={readOnly}
				isPreparing={identityLoading}
				returnPeriodContent={returnPeriodContent}
				blankPreviewSource={blankPreview}
				previewSource={preview}
				previewError={templateError ?? previewError}
				onRetryPreview={() => setTemplateRetry(value => value + 1)}
				downloadDisabled={!template || !period || periodMismatch}
			/>
		</PsmsModulePage>
	)
}
