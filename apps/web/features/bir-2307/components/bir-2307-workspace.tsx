"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Checkbox } from "@/core/components/ui/checkbox"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { useAuth } from "@/services/better-auth/context/auth-provider"
import { useRealtimeWorkspace } from "@/services/realtime/workspace-context"
import {
	calculateBir2307Totals,
	createDefaultBir2307FormData,
	normalizeBir2307FormData,
	validateBir2307FormData,
	type Bir2307FormData,
} from "@/app/(site)/(workspace)/accounting/bir-forms/2307-model"
import {
	generateBir2307Pdf,
	loadBir2307Template,
	pdf2307BlobFromBytes,
} from "@/app/(site)/(workspace)/accounting/bir-forms/2307-pdf"

import {
	useBir2307Detail,
	useBir2307List,
	useBir2307Mutations,
	useBir2307Sources,
	type Bir2307Direction,
	type Bir2307Record,
	type Bir2307Source,
} from "../api/use-bir-2307"
import {
	bir2307FurnishingDate,
	bir2307Period,
	currentBir2307Period,
} from "../lib/certificate-period"
import { Bir2307Modal } from "./bir-2307-modal"

const fingerprint = (form: Bir2307FormData, reference: string) =>
	JSON.stringify({ form, reference })
const statusLabel = (status: string, direction: Bir2307Direction) =>
	status === "submitted"
		? direction === "sales"
			? "Received"
			: "Issued"
		: status.charAt(0).toUpperCase() + status.slice(1)
const sourceParty = (source: Bir2307Source) =>
	source.partyId !== null
		? `id:${source.partyId}`
		: `party:${source.partyTin}:${source.partyName.trim().toLowerCase()}`
const currency = (value: number) =>
	new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(value)

function recordTax(record: Bir2307Record) {
	try {
		const form = normalizeBir2307FormData(record.formData)
		return currency(
			calculateBir2307Totals(form.incomeRows).taxWithheld +
				calculateBir2307Totals(form.businessRows).taxWithheld
		)
	} catch {
		return "Needs review"
	}
}

export function Bir2307Workspace({ direction }: { direction: Bir2307Direction }) {
	const identity = useRealtimeWorkspace()
	return (
		<ScopedBir2307Workspace
			key={`${identity?.userId}:${identity?.companyId}:${direction}`}
			direction={direction}
		/>
	)
}

function ScopedBir2307Workspace({ direction }: { direction: Bir2307Direction }) {
	const identity = useRealtimeWorkspace()
	const { session } = useAuth()
	const user = session?.user as
		| { role?: string; isAdmin?: boolean; workspaceRole?: string; isReadOnlyWorkspace?: boolean }
		| undefined
	const canWrite = Boolean(
		user &&
		!user.isReadOnlyWorkspace &&
		user.workspaceRole !== "viewer" &&
		(user.isAdmin === true || user.role === "accountant")
	)
	const list = useBir2307List(direction)
	const mutations = useBir2307Mutations()
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState("all")
	const [open, setOpen] = useState(false)
	const [recordId, setRecordId] = useState<number | null>(null)
	const [loadingRecord, setLoadingRecord] = useState(false)
	const [internalNumber, setInternalNumber] = useState<string | null>(null)
	const [status, setStatus] = useState("draft")
	const [form, setForm] = useState(() => createDefaultBir2307FormData(direction))
	const [reference, setReference] = useState("")
	const [savedFingerprint, setSavedFingerprint] = useState<string | null>(null)
	const [initialPeriod] = useState(() => currentBir2307Period())
	const [year, setYear] = useState(String(initialPeriod.year))
	const [quarter, setQuarter] = useState(initialPeriod.quarter)
	const [selectedSources, setSelectedSources] = useState<number[]>([])
	const [sourceIds, setSourceIds] = useState<number[]>([])
	const [sourceHash, setSourceHash] = useState<string | undefined>()
	const [sourceReferences, setSourceReferences] = useState<string[]>([])
	const [prepared, setPrepared] = useState(false)
	const [warnings, setWarnings] = useState<string[]>([])
	const [error, setError] = useState<string | null>(null)
	const [notice, setNotice] = useState<string | null>(null)
	const [busy, setBusy] = useState(false)
	const [isPreparing, setIsPreparing] = useState(false)
	const [showValidation, setShowValidation] = useState(false)
	const [template, setTemplate] = useState<ArrayBuffer | null>(null)
	const [blankPreview, setBlankPreview] = useState("")
	const [filledPreview, setFilledPreview] = useState<{ signature: string; url: string } | null>(
		null
	)
	const [previewError, setPreviewError] = useState<string | null>(null)
	const [templateRevision, setTemplateRevision] = useState(0)
	const operation = useRef(0)
	const pending = useRef(false)
	const preparing = useRef(false)
	const openRef = useRef(false)
	const detail = useBir2307Detail(direction, recordId, open && loadingRecord)
	const period = bir2307Period(year, quarter)
	const furnishingDate = bir2307FurnishingDate(year, quarter)
	const sources = useBir2307Sources(
		{ direction, year: period?.year ?? initialPeriod.year, quarter: quarter as 1 | 2 | 3 | 4 },
		open && recordId === null && period !== null
	)
	const signature = useMemo(() => JSON.stringify(form), [form])
	const dirty = savedFingerprint !== fingerprint(form, reference)
	const readOnly = !canWrite || ["reviewed", "finalized", "submitted", "voided"].includes(status)
	const effectiveStatus = !readOnly && dirty && status === "reviewed" ? "draft" : status
	const errors = showValidation ? validateBir2307FormData(form) : {}
	const records = useMemo(
		() =>
			(list.data ?? []).filter(
				record =>
					record.companyId === identity?.companyId &&
					record.formType === "2307" &&
					record.formData.direction === direction
			),
		[list.data, identity?.companyId, direction]
	)
	const filtered = records.filter(
		record =>
			(statusFilter === "all" || record.status === statusFilter) &&
			`${record.formNumber} ${record.formData.certificateReference ?? ""} ${direction === "sales" ? record.formData.payorName : record.formData.payeeName} ${record.periodStart} ${record.periodEnd}`
				.toLowerCase()
				.includes(search.trim().toLowerCase())
	)

	const applyRecord = useCallback(
		(record: Bir2307Record) => {
			if (record.companyId !== identity?.companyId || record.formData.direction !== direction)
				throw new Error(
					"The certificate belongs to a different workspace or direction. Reload before continuing."
				)
			const next = normalizeBir2307FormData(record.formData, direction)
			const nextReference = String(record.formData.certificateReference ?? "")
			setRecordId(record.id)
			setInternalNumber(record.formNumber)
			setStatus(record.status)
			setForm(next)
			setReference(nextReference)
			setSavedFingerprint(fingerprint(next, nextReference))
			setYear(String(record.formData.year ?? record.filingYear))
			setQuarter(
				Number(record.formData.quarter) ||
					Math.floor((Number(next.periodFrom.slice(5, 7)) - 1) / 3) + 1
			)
			const ids = Array.isArray(record.formData.sourceIds)
				? record.formData.sourceIds.filter((id): id is number => typeof id === "number")
				: []
			setSourceIds(ids)
			setSelectedSources(ids)
			setSourceHash(
				typeof record.formData.sourceHash === "string" ? record.formData.sourceHash : undefined
			)
			const snapshots = Array.isArray(record.formData.sourceSnapshots)
				? record.formData.sourceSnapshots
				: []
			setSourceReferences(
				snapshots.flatMap(value =>
					value &&
					typeof value === "object" &&
					"reference" in value &&
					typeof value.reference === "string"
						? [value.reference]
						: []
				)
			)
			setPrepared(true)
			setLoadingRecord(false)
		},
		[identity?.companyId, direction]
	)

	useEffect(() => {
		if (
			!open ||
			!loadingRecord ||
			detail.isFetching ||
			detail.isError ||
			!detail.data ||
			detail.data.id !== recordId
		)
			return
		try {
			applyRecord(detail.data)
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Unable to open this certificate.")
			setLoadingRecord(false)
		}
	}, [open, loadingRecord, detail.data, detail.isFetching, detail.isError, recordId, applyRecord])
	useEffect(
		() => () => {
			operation.current++
			openRef.current = false
		},
		[]
	)

	useEffect(() => {
		if (!open) return
		const controller = new AbortController()
		let objectUrl = ""
		setTemplate(null)
		setBlankPreview("")
		setPreviewError(null)
		void loadBir2307Template(controller.signal)
			.then(bytes => {
				if (controller.signal.aborted) return
				objectUrl = URL.createObjectURL(pdf2307BlobFromBytes(new Uint8Array(bytes)))
				setTemplate(bytes)
				setBlankPreview(objectUrl)
			})
			.catch(cause => {
				if (!controller.signal.aborted)
					setPreviewError(
						cause instanceof Error ? cause.message : "Unable to load the official PDF template."
					)
			})
		return () => {
			controller.abort()
			if (objectUrl) URL.revokeObjectURL(objectUrl)
		}
	}, [open, templateRevision])
	useEffect(() => {
		if (!open || !template || !prepared) return
		let active = true
		let objectUrl = ""
		const timer = window.setTimeout(() => {
			void generateBir2307Pdf(form, { templateBytes: template, preview: true })
				.then(bytes => {
					if (!active) return
					objectUrl = URL.createObjectURL(pdf2307BlobFromBytes(bytes))
					setFilledPreview({ signature, url: objectUrl })
					setPreviewError(null)
				})
				.catch(cause => {
					if (active)
						setPreviewError(
							cause instanceof Error
								? cause.message
								: "Review entered fields to update the PDF preview."
						)
				})
		}, 180)
		return () => {
			active = false
			window.clearTimeout(timer)
			if (objectUrl) URL.revokeObjectURL(objectUrl)
		}
	}, [open, template, prepared, form, signature])

	function resetPreparation() {
		operation.current++
		setPrepared(false)
		setSourceIds([])
		setSourceHash(undefined)
		setSourceReferences([])
		setWarnings([])
		setError(null)
		setNotice(null)
		setShowValidation(false)
		setForm(createDefaultBir2307FormData(direction))
		setReference("")
		setSavedFingerprint(null)
		setFilledPreview(null)
		if (template) setPreviewError(null)
	}
	function close(next: boolean) {
		if (pending.current && !preparing.current) return
		if (!next) {
			operation.current++
			openRef.current = false
			setLoadingRecord(false)
			setPrepared(false)
			pending.current = false
			preparing.current = false
			setBusy(false)
			setIsPreparing(false)
		}
		setOpen(next)
	}
	function start() {
		if (!canWrite) return
		resetPreparation()
		setRecordId(null)
		setInternalNumber(null)
		setStatus("draft")
		setSelectedSources([])
		setYear(String(initialPeriod.year))
		setQuarter(initialPeriod.quarter)
		setLoadingRecord(false)
		openRef.current = true
		setOpen(true)
	}
	function openRecord(record: Bir2307Record) {
		resetPreparation()
		setRecordId(record.id)
		setInternalNumber(record.formNumber)
		setStatus(record.status)
		setYear(String(record.formData.year ?? record.filingYear))
		setQuarter(Number(record.formData.quarter) || initialPeriod.quarter)
		setSelectedSources([])
		setLoadingRecord(true)
		openRef.current = true
		setOpen(true)
	}
	async function prepare(manual: boolean) {
		if (!period || pending.current || recordId !== null || (!manual && !selectedSources.length))
			return
		const revision = ++operation.current
		setBusy(true)
		pending.current = true
		preparing.current = true
		setIsPreparing(true)
		setError(null)
		setNotice(null)
		try {
			const result = await mutations.prefill.mutateAsync({
				direction,
				year: period.year,
				quarter: quarter as 1 | 2 | 3 | 4,
				sourceIds: manual ? [] : selectedSources,
			})
			if (!openRef.current || revision !== operation.current) return
			setForm(normalizeBir2307FormData(result.formData, direction))
			setSourceIds(result.sourceIds)
			setSourceHash(result.sourceHash)
			setPrepared(true)
			setSavedFingerprint(null)
			setWarnings(result.warnings)
			setSourceReferences(
				(sources.data?.sources ?? [])
					.filter(source => result.sourceIds.includes(source.id))
					.map(source => source.reference)
			)
			setNotice(
				"Company and known party details loaded. Enter and verify the actual certificate amounts, ATCs and supporting evidence before review or PDF output."
			)
		} catch (cause) {
			if (revision === operation.current)
				setError(cause instanceof Error ? cause.message : "Unable to load certificate details.")
		} finally {
			if (revision === operation.current) {
				pending.current = false
				preparing.current = false
				setBusy(false)
				setIsPreparing(false)
			}
		}
	}
	async function saveCurrent() {
		if (!prepared || !period || !canWrite || readOnly)
			throw new Error("Prepare an editable certificate before saving.")
		const result = await mutations.save.mutateAsync({
			...(recordId ? { id: recordId } : {}),
			direction,
			year: period.year,
			quarter: quarter as 1 | 2 | 3 | 4,
			sourceIds,
			...(sourceHash ? { sourceHash } : {}),
			certificateReference: reference.trim(),
			formData: form,
		})
		if (openRef.current) applyRecord(result)
		return result
	}
	async function run(action: () => Promise<void>) {
		if (pending.current) return
		pending.current = true
		setBusy(true)
		setError(null)
		setNotice(null)
		try {
			await action()
		} catch (cause) {
			if (openRef.current)
				setError(
					cause instanceof Error ? cause.message : "Unable to complete this certificate action."
				)
		} finally {
			pending.current = false
			if (openRef.current) setBusy(false)
		}
	}
	async function checkReady() {
		setShowValidation(true)
		if (!prepared || Object.keys(validateBir2307FormData(form)).length)
			throw new Error("Complete and review the certificate details highlighted below.")
		// Validate the actual official-page layout before an immutable review or output audit.
		await generateBir2307Pdf(form, { ...(template ? { templateBytes: template } : {}) })
	}
	function save() {
		if (!prepared || readOnly) return
		void run(async () => {
			await saveCurrent()
			setNotice("Draft saved. Review, finalization and receipt/issuance remain separate actions.")
		})
	}
	function changeStatus(next: "reviewed" | "finalized" | "submitted" | "voided") {
		if (!canWrite || !recordId || status === "voided") return
		if (
			!window.confirm(
				next === "voided"
					? "Void this saved certificate? Its history and source references are retained; unsaved edits are not saved."
					: `Record this certificate as ${statusLabel(next, direction).toLowerCase()}? This does not submit a tax return to the BIR.`
			)
		)
			return
		void run(async () => {
			let id = recordId
			if (next !== "voided") {
				await checkReady()
				if (!readOnly && dirty) {
					const saved = await saveCurrent()
					id = saved.id
					if (next !== "reviewed")
						throw new Error(
							"Changes were saved as a draft. Mark the updated certificate reviewed before continuing."
						)
				}
			}
			const result = await mutations.status.mutateAsync({ direction, id, status: next })
			applyRecord(result)
			setNotice(`Certificate marked ${statusLabel(result.status, direction).toLowerCase()}.`)
		})
	}
	function download() {
		if (!prepared || status === "voided") return
		void run(async () => {
			await checkReady()
			const saved = !readOnly ? await saveCurrent() : null
			const id = saved?.id ?? recordId
			if (!id) throw new Error("Save the certificate before downloading.")
			const verified = await mutations.output.mutateAsync({ direction, id })
			const data = normalizeBir2307FormData(verified.formData, direction)
			const bytes = await generateBir2307Pdf(data, {
				...(template ? { templateBytes: template } : {}),
			})
			if (!openRef.current) return
			const url = URL.createObjectURL(pdf2307BlobFromBytes(bytes))
			const anchor = document.createElement("a")
			anchor.href = url
			anchor.download = `${verified.formNumber.replace(/[^a-zA-Z0-9_-]/g, "-")}.pdf`
			anchor.click()
			window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
			setNotice(
				"Official PDF downloaded. The certificate’s review / receipt / issuance status has not been advanced."
			)
		})
	}
	const firstSource = sources.data?.sources.find(source => selectedSources.includes(source.id))
	const preparationControls = (
		<section className="bg-muted/20 min-w-0 space-y-4 rounded-xl border p-4">
			<div>
				<h2 className="font-semibold">Certificate quarter and source documents</h2>
				<p className="text-muted-foreground mt-1 text-xs">
					{recordId
						? "The saved quarter and source links stay with this certificate."
						: "Choose the quarter here. Changing it clears the unsaved certificate details."}
				</p>
			</div>
			<div className="grid gap-3 sm:grid-cols-2">
				<div className="space-y-1.5">
					<Label htmlFor="cwt-year">Year</Label>
					<Input
						id="cwt-year"
						value={year}
						inputMode="numeric"
						maxLength={4}
						disabled={recordId !== null || busy}
						onChange={event => {
							resetPreparation()
							setYear(event.target.value)
							setSelectedSources([])
						}}
					/>
				</div>
				<div className="space-y-1.5">
					<Label htmlFor="cwt-quarter">Quarter</Label>
					<select
						id="cwt-quarter"
						value={quarter}
						className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
						disabled={recordId !== null || busy}
						onChange={event => {
							resetPreparation()
							setQuarter(Number(event.target.value))
							setSelectedSources([])
						}}
					>
						{[1, 2, 3, 4].map(value => (
							<option key={value} value={value}>
								Q{value}
							</option>
						))}
					</select>
				</div>
			</div>
			{!period ? (
				<p role="alert" className="text-destructive text-sm">
					Enter a four-digit year between 1900 and 9999.
				</p>
			) : (
				<p className="text-muted-foreground text-xs tabular-nums">
					{period.periodStart} to {period.periodEnd}
				</p>
			)}
			{period ? (
				<div className="space-y-1 rounded-lg border p-3 text-sm">
					<p className="font-medium">
						Standard EWT certificate furnishing date:{" "}
						{furnishingDate
							? new Intl.DateTimeFormat("en-PH", {
									timeZone: "UTC",
									month: "long",
									day: "numeric",
									year: "numeric",
								}).format(new Date(`${furnishingDate}T00:00:00Z`))
							: "Outside the supported date range"}
					</p>
					<p className="text-muted-foreground text-xs">
						The withholding agent furnishes the certificate within 20 days after the quarter closes,
						or with payment when the payee requests it. This is certificate delivery guidance, not a
						BIR return filing deadline. Check applicable BIR advisories.
					</p>
					<a
						href="https://bir-cdn.bir.gov.ph/local/pdf/RR%20No.%2011-2018.pdf"
						target="_blank"
						rel="noreferrer"
						className="text-primary text-xs underline underline-offset-2"
					>
						BIR RR 11-2018 — certificate furnishing rule
					</a>
				</div>
			) : null}
			{loadingRecord ? (
				<p role="status" className="text-muted-foreground text-sm">
					Loading the saved certificate…
				</p>
			) : null}
			{detail.isError && loadingRecord ? (
				<div role="alert" className="text-destructive space-y-2 text-sm">
					<p>{detail.error.message}</p>
					<Button variant="outline" size="sm" onClick={() => void detail.refetch()}>
						Retry certificate
					</Button>
				</div>
			) : null}
			{recordId === null && period ? (
				<>
					<p className="text-muted-foreground text-xs">
						Posted invoices provide party details and source references. Invoice amounts, VAT and
						generic withholding adjustments do not establish a received or issued 2307 certificate.
					</p>
					{sources.isPending ? (
						<p role="status" className="text-muted-foreground text-sm">
							Loading posted source invoices…
						</p>
					) : sources.isError ? (
						<div role="alert" className="text-destructive space-y-2 text-sm">
							<p>{sources.error.message}</p>
							<Button size="sm" variant="outline" onClick={() => void sources.refetch()}>
								Retry source invoices
							</Button>
						</div>
					) : (
						<div className="max-h-64 space-y-2 overflow-y-auto rounded-lg border p-2">
							{(sources.data?.sources ?? []).map(source => {
								const selected = selectedSources.includes(source.id)
								const differentParty =
									firstSource && sourceParty(firstSource) !== sourceParty(source)
								return (
									<label
										key={source.id}
										className={`flex items-start gap-2 rounded-md p-2 text-sm ${differentParty && !selected ? "opacity-50" : "hover:bg-muted"}`}
									>
										<Checkbox
											checked={selected}
											disabled={busy || Boolean(differentParty && !selected)}
											aria-label={`Select source ${source.reference}`}
											onCheckedChange={checked => {
												resetPreparation()
												setSelectedSources(current =>
													checked === true
														? [...current, source.id]
														: current.filter(id => id !== source.id)
												)
											}}
										/>
										<span className="min-w-0">
											<span className="block font-medium">{source.reference}</span>
											<span className="text-muted-foreground block text-xs">
												{source.partyName || "Party not configured"} · {source.date} · Invoice
												amount {source.incomeAmount}
											</span>
											{source.withholdingAmount !== null ? (
												<span className="text-muted-foreground block text-xs">
													Generic invoice adjustment: {source.withholdingAmount} — verify actual EWT
													separately.
												</span>
											) : null}
										</span>
									</label>
								)
							})}
							{!sources.data?.sources.length ? (
								<p className="text-muted-foreground p-2 text-xs">
									No eligible posted invoices for this quarter. You can start a manual certificate
									from actual supporting evidence.
								</p>
							) : null}
						</div>
					)}
					<p className="text-muted-foreground text-xs">
						One counterparty per certificate. Select invoices from that party only.
					</p>
					<div className="flex flex-wrap gap-2">
						<Button
							type="button"
							variant="outline"
							disabled={busy || !selectedSources.length || sources.isError}
							onClick={() => void prepare(false)}
						>
							Load selected sources
						</Button>
						<Button
							type="button"
							variant="outline"
							disabled={busy}
							onClick={() => void prepare(true)}
						>
							Start manual certificate
						</Button>
					</div>
				</>
			) : null}
			{[...(sources.data?.warnings ?? []), ...warnings]
				.filter((value, index, values) => values.indexOf(value) === index)
				.map(warning => (
					<p
						key={warning}
						className="rounded-md border border-amber-500/30 bg-amber-500/5 p-2 text-xs"
					>
						{warning}
					</p>
				))}
			{prepared ? (
				<p className="text-muted-foreground text-xs break-words">
					{sourceIds.length
						? `Linked source references: ${sourceReferences.join(", ") || sourceIds.map(id => `ID ${id}`).join(", ")}`
						: "Manual certificate — amounts and party details require your supporting evidence."}
				</p>
			) : null}
		</section>
	)

	return (
		<PsmsModulePage
			title={`2307 Withholding Tax — ${direction === "sales" ? "Sales" : "Purchases"}`}
			description={
				direction === "sales"
					? "Record certificates received from customers for income paid to your company."
					: "Prepare certificates issued to suppliers for actual creditable tax withheld on payments."
			}
			headerChildren={
				canWrite ? <Button onClick={start}>Create 2307 certificate</Button> : undefined
			}
		>
			<div className="space-y-5">
				<p className="text-muted-foreground rounded-xl border p-4 text-sm">
					{direction === "sales"
						? "Your company is the payee; the customer is the payor / withholding agent."
						: "Your company is the payor / withholding agent; the supplier is the payee."}{" "}
					Select the quarter inside Create, load known invoice details or start manual entry, then
					review actual EWT evidence. Save a draft before completing review and downloading the
					official certificate.
				</p>
				<div className="flex flex-wrap gap-3">
					<Input
						className="max-w-xl"
						aria-label="Search 2307 certificates"
						placeholder="Search internal reference, party, certificate reference or dates…"
						value={search}
						onChange={event => setSearch(event.target.value)}
					/>
					<select
						aria-label="2307 certificate status"
						className="border-input bg-background h-9 rounded-md border px-3 text-sm"
						value={statusFilter}
						onChange={event => setStatusFilter(event.target.value)}
					>
						<option value="all">All statuses</option>
						{["draft", "reviewed", "finalized", "submitted", "voided"].map(value => (
							<option key={value} value={value}>
								{statusLabel(value, direction)}
							</option>
						))}
					</select>
					<Button variant="outline" onClick={() => void list.refetch()}>
						Refresh
					</Button>
				</div>
				{list.isError ? (
					<p role="alert" className="text-destructive rounded-lg border p-3 text-sm">
						{list.error.message}
					</p>
				) : null}
				<div className="overflow-x-auto rounded-xl border">
					<table className="w-full min-w-[850px] text-left text-sm">
						<thead className="bg-muted/50">
							<tr>
								{[
									"Internal reference",
									direction === "sales" ? "Customer / payor" : "Supplier / payee",
									"Certificate period",
									"Tax withheld",
									"Status",
									"Action",
								].map(value => (
									<th key={value} className="p-4">
										{value}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{filtered.map(record => (
								<tr key={record.id} className="border-t">
									<td className="p-4">
										<p className="font-medium">{record.formNumber}</p>
										{record.formData.certificateReference ? (
											<p className="text-muted-foreground mt-1 text-xs">
												Control ref: {String(record.formData.certificateReference)}
											</p>
										) : null}
									</td>
									<td className="p-4">
										{String(
											direction === "sales"
												? record.formData.payorName || "Not configured"
												: record.formData.payeeName || "Not configured"
										)}
									</td>
									<td className="p-4 tabular-nums">
										{record.periodStart} to {record.periodEnd}
									</td>
									<td className="p-4 tabular-nums">{recordTax(record)}</td>
									<td className="p-4">
										<Badge variant="outline">{statusLabel(record.status, direction)}</Badge>
									</td>
									<td className="p-4">
										<Button variant="outline" size="sm" onClick={() => openRecord(record)}>
											Open
										</Button>
									</td>
								</tr>
							))}
							{!filtered.length ? (
								<tr>
									<td colSpan={6} className="text-muted-foreground p-8 text-center">
										{list.isPending
											? "Loading certificates…"
											: list.isError
												? "Reload the certificate list to try again."
												: "No certificates match these filters."}
									</td>
								</tr>
							) : null}
						</tbody>
					</table>
				</div>
			</div>
			<Bir2307Modal
				open={open}
				direction={direction}
				form={form}
				onFormChange={setForm}
				reference={reference}
				onReferenceChange={value => {
					setReference(value)
					setForm(current => ({ ...current, ewtConfirmed: false }))
				}}
				internalNumber={internalNumber}
				statusLabel={
					dirty && status === "reviewed"
						? "Unsaved changes — review again"
						: statusLabel(status, direction)
				}
				quarter={quarter}
				prepared={prepared}
				readOnly={readOnly}
				canWrite={canWrite}
				busy={busy}
				isPreparing={isPreparing}
				onOpenChange={close}
				onSave={save}
				onDownload={download}
				onStatus={changeStatus}
				status={effectiveStatus}
				preparationControls={preparationControls}
				errors={errors}
				error={error}
				notice={notice}
				previewSource={
					open && prepared && filledPreview?.signature === signature
						? filledPreview.url
						: blankPreview
				}
				blankPreviewSource={blankPreview}
				previewError={previewError}
				onRetryPreview={() => {
					setFilledPreview(null)
					setTemplateRevision(value => value + 1)
				}}
			/>
		</PsmsModulePage>
	)
}
