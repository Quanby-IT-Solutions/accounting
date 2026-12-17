"use client"

import { useEffect, useRef, useState, type RefObject } from "react"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { getApiErrorMessage } from "@/core/lib/api-error"

import {
	formatSerial,
	MAX_INVOICE_SERIAL,
	normalizeInvoiceNumbering,
	serialCount,
	serialError,
	serialGuide,
	typeSerial,
	type InvoiceNumbering,
} from "../lib/invoice-numbering"
import { BranchSeriesSetup } from "./branch-series-setup"

type InvoiceSeriesSetupProps = {
	companyId: string
	documentType: InvoiceNumbering["documentType"]
	onSaved: (series: InvoiceNumbering) => void
	canConfigure: boolean
	/** The invoice number length chosen in the template. Every number is typed at this length. */
	digits?: number
	/** Saves a newly chosen length first, so the server checks the range against it. */
	saveDigits?: () => Promise<boolean>
	/** Ask for the number range only. BIR references and branch series are entered elsewhere. */
	rangeOnly?: boolean
	/** Numbers typed earlier and not saved yet. */
	draft?: Record<string, unknown>
	onDraftChange?: (draft: Record<string, string>) => void
	/** Lets the page's own button save the range. It answers false when the user must fix it. */
	saveRef?: RefObject<(() => Promise<boolean>) | null>
}

const EMPTY_FIELDS = {
	startNo: "",
	nextNo: "",
	endNo: "",
	looseLeafPermitNo: "",
	looseLeafPermitIssuedAt: "",
	looseLeafPermitValidUntil: "",
	ptuNo: "",
	dateIssued: "",
	prefix: "",
}

type Field = {
	key: keyof typeof EMPTY_FIELDS
	label: string
	help: string
	numeric?: boolean
	type?: "date"
}

const NUMBER_FIELDS = [
	{
		key: "startNo",
		label: "Starting number",
		help: "First number in your registered range.",
		numeric: true,
	},
	{
		key: "nextNo",
		label: "Next unused number",
		help: "For a new range, the same as the starting number.",
		numeric: true,
	},
	{
		key: "endNo",
		label: "Last allowed number",
		help: "The end of the range, not the last invoice issued.",
		numeric: true,
	},
] as const satisfies readonly Field[]

const REGISTRATION_FIELDS: Field[] = [
	{
		key: "looseLeafPermitNo",
		label: "Permit to Use Loose Leaf no. (optional)",
		help: "Record an existing loose-leaf permit reference only when it applies to this client's invoices.",
	},
	{
		key: "looseLeafPermitIssuedAt",
		label: "Loose-leaf permit date issued (optional)",
		help: "Use the issue date printed on the loose-leaf permit.",
		type: "date",
	},
	{
		key: "looseLeafPermitValidUntil",
		label: "Loose-leaf permit valid until (optional)",
		help: "Kept on file, not printed on the invoice. Leave blank when the permit has no validity date.",
		type: "date",
	},
	{
		key: "ptuNo",
		label: "Client POS PTU no. (if applicable)",
		help: "Record an existing client POS Permit to Use reference only when applicable.",
	},
	{
		key: "dateIssued",
		label: "Client PTU issue date (optional)",
		help: "Copy the issue date from the same client PTU document, if applicable.",
		type: "date",
	},
]

type FooterFields = Pick<
	typeof EMPTY_FIELDS,
	"looseLeafPermitNo" | "looseLeafPermitIssuedAt" | "looseLeafPermitValidUntil"
>

function footerReferenceError(
	fields: FooterFields
): { field: Field["key"]; message: string } | null {
	for (const [dateKey, numberKey, label] of [
		["looseLeafPermitIssuedAt", "looseLeafPermitNo", "loose-leaf permit"],
		["looseLeafPermitValidUntil", "looseLeafPermitNo", "loose-leaf permit"],
	] as const) {
		const date = fields[dateKey]
		if (!date) continue
		if (
			!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
			Number.isNaN(Date.parse(date)) ||
			new Date(date).toISOString().slice(0, 10) !== date
		)
			return { field: dateKey, message: `Enter a valid ${label} issue date.` }
		if (!fields[numberKey].trim())
			return {
				field: numberKey,
				message: `Enter the ${label} number for its issue date, or leave the date blank.`,
			}
	}
	if (
		fields.looseLeafPermitValidUntil &&
		fields.looseLeafPermitIssuedAt &&
		fields.looseLeafPermitValidUntil < fields.looseLeafPermitIssuedAt
	)
		return {
			field: "looseLeafPermitValidUntil",
			message: "Loose-leaf permit Valid Until cannot be earlier than the date issued.",
		}
	if (fields.looseLeafPermitValidUntil && !fields.looseLeafPermitIssuedAt)
		return {
			field: "looseLeafPermitIssuedAt",
			message: "Enter the loose-leaf permit date issued with its Valid Until date.",
		}
	return null
}

const FOOTER_FIELDS = REGISTRATION_FIELDS.filter(field =>
	["looseLeafPermitNo", "looseLeafPermitIssuedAt", "looseLeafPermitValidUntil"].includes(field.key)
)

function footerFieldsForSeries(series: InvoiceNumbering): FooterFields {
	return {
		looseLeafPermitNo: series.looseLeafPermitNo ?? "",
		looseLeafPermitIssuedAt: series.looseLeafPermitIssuedAt ?? "",
		looseLeafPermitValidUntil: series.looseLeafPermitValidUntil ?? "",
	}
}

/** Edit footer references on an existing series without changing its number allocation. */
export function InvoiceFooterSettings({
	companyId,
	documentType,
	canConfigure,
	onSeriesChange,
	digits,
	saveDigits,
	rangeOnly = false,
	draft,
	onDraftChange,
	saveRef,
}: {
	companyId: string
	documentType: InvoiceNumbering["documentType"]
	canConfigure: boolean
	onSeriesChange: (series: InvoiceNumbering | null) => void
	/** During setup, confirm a saved range instead of asking for its permit. */
	rangeOnly?: boolean
} & Pick<
	InvoiceSeriesSetupProps,
	"digits" | "saveDigits" | "draft" | "onDraftChange" | "saveRef"
>) {
	const [current, setCurrent] = useState<{ id: number; series: InvoiceNumbering } | null>(null)
	const [fields, setFields] = useState<FooterFields>({
		looseLeafPermitNo: "",
		looseLeafPermitIssuedAt: "",
		looseLeafPermitValidUntil: "",
	})
	const [loading, setLoading] = useState(true)
	const [loadAttempt, setLoadAttempt] = useState(0)
	const [saving, setSaving] = useState(false)
	const [saved, setSaved] = useState(false)
	const [missingSeries, setMissingSeries] = useState(false)
	const [branchSeries, setBranchSeries] = useState(false)
	const [error, setError] = useState<{ field?: Field["key"]; message: string } | null>(null)
	const saveRequest = useRef<AbortController | null>(null)
	const mounted = useRef(false)

	useEffect(() => {
		mounted.current = true
		return () => {
			mounted.current = false
			saveRequest.current?.abort()
		}
	}, [])

	useEffect(() => {
		const controller = new AbortController()
		let cancelled = false
		setLoading(true)
		setError(null)
		setMissingSeries(false)
		setBranchSeries(false)
		setCurrent(null)
		onSeriesChange(null)
		fetch(`/api/setup/document-series/resolve?documentType=${documentType}`, {
			cache: "no-store",
			signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
		})
			.then(async response => {
				const payload: unknown = await response.json().catch(() => null)
				if (cancelled) return
				const result = payload as {
					source?: string
					series?: { id?: unknown; source?: string }
				} | null
				const raw = result?.series
				const branch = result?.source === "branch" || raw?.source === "branch"
				setBranchSeries(branch)
				if (response.status === 404 || response.status === 409) {
					setMissingSeries(true)
					return
				}
				if (!response.ok)
					throw new Error(getApiErrorMessage(payload, "Unable to load invoice footer details."))
				const series = normalizeInvoiceNumbering(raw, companyId, documentType)
				if (!series || typeof raw?.id !== "number" || !Number.isSafeInteger(raw.id) || raw.id < 1)
					throw new Error("The invoice series could not be verified. Please retry.")
				if (!branch) {
					setCurrent({ id: raw.id, series })
					setFields(footerFieldsForSeries(series))
				}
				onSeriesChange(series)
			})
			.catch(failure => {
				if (!cancelled)
					setError({
						message:
							failure instanceof Error ? failure.message : "Unable to load invoice footer details.",
					})
			})
			.finally(() => {
				if (!cancelled) setLoading(false)
			})
		return () => {
			cancelled = true
			controller.abort()
		}
	}, [companyId, documentType, loadAttempt, onSeriesChange])

	async function saveFooter() {
		if (branchSeries || !current || !canConfigure || saveRequest.current) return
		const invalid = footerReferenceError(fields)
		if (invalid) {
			setError(invalid)
			return
		}
		const controller = new AbortController()
		saveRequest.current = controller
		setSaving(true)
		setError(null)
		setSaved(false)
		try {
			const response = await fetch("/api/setup/document-series", {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]),
				body: JSON.stringify({
					id: current.id,
					looseLeafPermitNo: fields.looseLeafPermitNo.trim(),
					looseLeafPermitIssuedAt: fields.looseLeafPermitIssuedAt,
					looseLeafPermitValidUntil: fields.looseLeafPermitValidUntil,
				}),
			})
			const payload: unknown = await response.json().catch(() => null)
			if (!mounted.current || controller.signal.aborted) return
			if (!response.ok)
				throw new Error(getApiErrorMessage(payload, "Unable to save invoice footer details."))
			const raw = (payload as { series?: { id?: unknown } } | null)?.series
			const series = normalizeInvoiceNumbering(raw, companyId, documentType)
			if (!series || raw?.id !== current.id)
				throw new Error("The saved invoice footer details could not be verified. Please retry.")
			setCurrent({ id: current.id, series })
			setFields(footerFieldsForSeries(series))
			setSaved(true)
			onSeriesChange(series)
		} catch (failure) {
			if (mounted.current && !controller.signal.aborted)
				setError({
					message:
						failure instanceof Error ? failure.message : "Unable to save invoice footer details.",
				})
		} finally {
			if (saveRequest.current === controller) saveRequest.current = null
			if (mounted.current && !controller.signal.aborted) setSaving(false)
		}
	}

	// Without a series there is no footer to edit yet, so the numbering setup is the whole section.
	if (missingSeries && !branchSeries)
		return (
			<div className="mt-5">
				<InvoiceSeriesSetup
					companyId={companyId}
					documentType={documentType}
					canConfigure={canConfigure}
					digits={digits}
					saveDigits={saveDigits}
					rangeOnly
					draft={draft}
					onDraftChange={onDraftChange}
					saveRef={saveRef}
					onSaved={series => {
						onSeriesChange(series)
						setLoadAttempt(value => value + 1)
					}}
				/>
			</div>
		)

	if (rangeOnly && current)
		return (
			<section className="bg-card mt-5 space-y-1 rounded-lg border p-5" role="status">
				<h3 className="text-base font-medium">Invoice numbering is saved</h3>
				<p className="text-muted-foreground text-sm">
					Numbers {formatSerial(current.series.startNo, digits)} to{" "}
					{formatSerial(current.series.endNo, digits)}
					{branchSeries && current.series.prefix ? `, prefix ${current.series.prefix}` : ""}. Next
					unused number: {formatSerial(current.series.nextNo, digits)}.
				</p>
			</section>
		)

	return (
		<section
			className="bg-card mt-5 space-y-5 rounded-lg border p-5"
			aria-labelledby="invoice-footer-title"
		>
			<div className="space-y-1">
				<h2 id="invoice-footer-title" className="text-base font-medium">
					Invoice footer details
				</h2>
				<p className="text-muted-foreground text-xs leading-relaxed">
					{branchSeries
						? "The branch’s saved invoice series supplies its permit and numbering range."
						: "Enter the loose-leaf permit for this invoice series, if applicable. The approved series comes from the saved numbering range."}
				</p>
			</div>
			{loading ? (
				<p role="status" className="text-muted-foreground text-sm">
					Loading footer details…
				</p>
			) : null}
			{branchSeries ? (
				<a className="text-primary text-sm underline" href="/settings/branches">
					Manage this branch’s invoice series and permit
				</a>
			) : null}
			{current ? (
				<>
					<fieldset
						disabled={saving || !canConfigure}
						className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
					>
						<legend className="sr-only">Invoice footer registrations</legend>
						{FOOTER_FIELDS.map(field => {
							const key = field.key as keyof FooterFields
							const id = `invoice-footer-${documentType}-${key}`
							return (
								<div key={key} className="space-y-1.5">
									<Label htmlFor={id} className="text-sm">
										{field.label}
									</Label>
									<Input
										id={id}
										className="h-10"
										type={field.type ?? "text"}
										value={fields[key]}
										aria-invalid={error?.field === key || undefined}
										aria-describedby={`${id}-help${error?.field === key ? " invoice-footer-error" : ""}`}
										onChange={event => {
											setFields(previous => ({ ...previous, [key]: event.target.value }))
											setError(null)
											setSaved(false)
										}}
									/>
									<p id={`${id}-help`} className="text-muted-foreground text-xs">
										{field.help}
									</p>
								</div>
							)
						})}
					</fieldset>
					{canConfigure ? (
						<Button type="button" disabled={saving} onClick={() => void saveFooter()}>
							{saving ? "Saving footer details…" : "Save footer details"}
						</Button>
					) : (
						<p className="text-muted-foreground text-xs">
							Ask your company administrator to update these references.
						</p>
					)}
					{saved ? (
						<p role="status" className="text-xs">
							Invoice footer details saved.
						</p>
					) : null}
				</>
			) : null}
			{error ? (
				<div id="invoice-footer-error" role="alert" className="text-destructive space-y-2 text-xs">
					<p>{error.message}</p>
					{!current ? (
						<Button
							type="button"
							variant="outline"
							onClick={() => setLoadAttempt(value => value + 1)}
						>
							Retry footer details
						</Button>
					) : null}
				</div>
			) : null}
		</section>
	)
}

export function InvoiceSeriesSetup(props: InvoiceSeriesSetupProps) {
	return (
		<section className="bg-card rounded-lg border">
			<div className="space-y-1 border-b p-5">
				<h3 className="text-base font-medium">
					Set up{" "}
					{props.documentType === "service_invoice"
						? "service"
						: props.documentType === "commercial_invoice"
							? "commercial"
							: "sales"}{" "}
					invoice numbering
				</h3>
				<p className="text-muted-foreground text-sm">
					You need a saved number range before you can issue this type of invoice.
				</p>
			</div>
			<div className="p-5">
				{props.canConfigure ? (
					<InvoiceSeriesSetupForm key={`${props.companyId}:${props.documentType}`} {...props} />
				) : (
					<p className="text-muted-foreground text-sm">
						Ask your company administrator to configure invoice numbering before saving an invoice.
					</p>
				)}
			</div>
			{props.rangeOnly ? null : (
				<div className="border-t p-5">
					<BranchSeriesSetup
						documentType={props.documentType}
						canConfigure={props.canConfigure}
						digits={props.digits}
					/>
				</div>
			)}
		</section>
	)
}

function InvoiceSeriesSetupForm({
	companyId,
	documentType,
	onSaved,
	digits,
	saveDigits,
	rangeOnly = false,
	draft,
	onDraftChange,
	saveRef,
}: InvoiceSeriesSetupProps) {
	const [fields, setFields] = useState(() => {
		const initial = { ...EMPTY_FIELDS }
		for (const key of ["startNo", "nextNo", "endNo"] as const)
			if (typeof draft?.[key] === "string") initial[key] = draft[key]
		return initial
	})
	const [saving, setSaving] = useState(false)
	const [registrationOpen, setRegistrationOpen] = useState(false)
	const [error, setError] = useState<{ field?: Field["key"]; message: string } | null>(null)
	const request = useRef<AbortController | null>(null)
	const mounted = useRef(false)
	const errorRef = useRef<HTMLDivElement | null>(null)
	const documentTitle =
		documentType === "service_invoice"
			? "Service Invoice"
			: documentType === "commercial_invoice"
				? "Commercial Invoice"
				: "Sales Invoice"

	useEffect(() => {
		mounted.current = true
		return () => {
			mounted.current = false
			request.current?.abort()
		}
	}, [])

	// Choosing another length rewrites complete entries, so 000001 becomes 00000001.
	const shownDigits = useRef(digits)
	useEffect(() => {
		const previous = shownDigits.current
		if (!digits || previous === digits) return
		shownDigits.current = digits
		if (!previous) return
		const resized: Record<string, string> = {}
		for (const { key } of NUMBER_FIELDS) {
			const value = fields[key]
			if (!/^\d+$/.test(value) || value.length !== previous) continue
			const next = formatSerial(Number(value), digits)
			if (next.length === digits) resized[key] = next
		}
		if (!Object.keys(resized).length) return
		setFields(current => ({ ...current, ...resized }))
		onDraftChange?.(resized)
		// Only a new length resizes the entries, never typing.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [digits])

	async function saveSeries(): Promise<boolean> {
		if (request.current) return false
		setError(null)
		for (const field of NUMBER_FIELDS) {
			const value = fields[field.key].trim()
			let message: string | undefined
			if (digits) message = serialError(field.label, value, digits) ?? undefined
			else if (!/^\d+$/.test(value))
				message = `Enter a whole number for ${field.label.toLowerCase()} (digits only).`
			else if (Number(value) < 1) message = `${field.label} must be at least 1.`
			else if (!Number.isSafeInteger(Number(value)) || Number(value) > MAX_INVOICE_SERIAL)
				message = `${field.label} cannot exceed 999,999,999,999.`
			if (message) {
				setError({ field: field.key, message })
				return false
			}
		}
		const startNo = Number(fields.startNo.trim())
		const nextNo = Number(fields.nextNo.trim())
		const endNo = Number(fields.endNo.trim())
		if (startNo > endNo) {
			setError({ field: "endNo", message: "Starting number cannot exceed the last number." })
			return false
		}
		if (nextNo < startNo) {
			setError({
				field: "nextNo",
				message: "Next unused number cannot be lower than the starting number.",
			})
			return false
		}
		if (nextNo > endNo) {
			setError({
				field: "nextNo",
				message:
					"Next unused number exceeds the last number. This range has no unused numbers; check the range or set up a new one.",
			})
			return false
		}
		const footerError = footerReferenceError(fields)
		if (footerError) {
			setRegistrationOpen(true)
			setError(footerError)
			return false
		}
		if (
			fields.dateIssued &&
			(!/^\d{4}-\d{2}-\d{2}$/.test(fields.dateIssued) ||
				Number.isNaN(Date.parse(fields.dateIssued)) ||
				new Date(fields.dateIssued).toISOString().slice(0, 10) !== fields.dateIssued)
		) {
			setRegistrationOpen(true)
			setError({ field: "dateIssued", message: "Enter a valid client PTU issue date." })
			return false
		}
		if (fields.dateIssued && !fields.ptuNo.trim()) {
			setRegistrationOpen(true)
			setError({
				field: "ptuNo",
				message: "Enter the client's PTU number for this issue date, or leave the PTU date blank.",
			})
			return false
		}

		const controller = new AbortController()
		request.current = controller
		setSaving(true)
		try {
			if (saveDigits && !(await saveDigits())) {
				if (mounted.current)
					setError({
						message:
							"The new invoice number length could not be saved, so the numbers were not saved either. Please try again.",
					})
				return false
			}
			if (!mounted.current || controller.signal.aborted) return false
			const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)])
			const response = await fetch("/api/setup/document-series", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				signal,
				body: JSON.stringify({
					documentType,
					documentTitle,
					startNo,
					nextNo,
					endNo,
					looseLeafPermitNo: fields.looseLeafPermitNo.trim() || undefined,
					looseLeafPermitIssuedAt: fields.looseLeafPermitIssuedAt || undefined,
					looseLeafPermitValidUntil: fields.looseLeafPermitValidUntil || undefined,
					ptuNo: fields.ptuNo.trim() || undefined,
					dateIssued: fields.dateIssued || undefined,
					prefix: fields.prefix.trim(),
					isPrimary: true,
				}),
			})
			const payload: unknown = await response.json().catch(() => null)
			if (!mounted.current || controller.signal.aborted) return false
			if (signal.aborted) throw signal.reason
			if (!response.ok && response.status !== 409) {
				setError({
					message: getApiErrorMessage(
						payload,
						"Unable to save invoice numbering. Please try again."
					),
				})
				return false
			}
			const savedSeries = response.ok
				? normalizeInvoiceNumbering(
						(payload as { series?: unknown } | null)?.series,
						companyId,
						documentType
					)
				: null
			if (savedSeries) {
				onSaved(savedSeries)
				return true
			}
			// A conflict or incomplete save response does not prove a usable series
			// exists. Verify once, within the original request deadline.
			const verification = await fetch(
				`/api/setup/document-series/resolve?documentType=${documentType}`,
				{ cache: "no-store", signal }
			)
			const verifiedPayload: unknown = await verification.json().catch(() => null)
			if (!mounted.current || controller.signal.aborted) return false
			if (signal.aborted) throw signal.reason
			if (!verification.ok) {
				setError({
					message: getApiErrorMessage(
						verifiedPayload,
						"Unable to verify invoice numbering. Please try again."
					),
				})
				return false
			}
			const verifiedSeries = normalizeInvoiceNumbering(
				(verifiedPayload as { series?: unknown } | null)?.series,
				companyId,
				documentType
			)
			if (!verifiedSeries) {
				setError({
					message:
						"The saved invoice numbering could not be verified. Check the range and try again.",
				})
				return false
			}
			onSaved(verifiedSeries)
			return true
		} catch {
			if (mounted.current && !controller.signal.aborted)
				setError({
					message: "Unable to save invoice numbering. Check your connection and try again.",
				})
			return false
		} finally {
			if (request.current === controller) request.current = null
			if (mounted.current && !controller.signal.aborted) setSaving(false)
		}
	}

	// The page's save button reads the latest entries. A blank range can be set up later.
	useEffect(() => {
		if (!saveRef) return
		saveRef.current = async () => {
			if (Object.values(fields).every(value => !value.trim())) return true
			const saved = await saveSeries()
			if (!saved) errorRef.current?.scrollIntoView({ block: "center" })
			return saved
		}
		return () => {
			saveRef.current = null
		}
	})

	function renderField(field: Field) {
		const id = `invoice-series-${documentType}-${field.key}`
		const invalid = error?.field === field.key
		const numberDigits = field.numeric ? digits : undefined
		return (
			<div key={field.key} className="space-y-1.5">
				<Label htmlFor={id} className="text-sm">
					{field.label}
				</Label>
				<Input
					id={id}
					className="h-10"
					type={field.type ?? "text"}
					inputMode={field.numeric ? "numeric" : undefined}
					aria-invalid={invalid || undefined}
					aria-describedby={`${id}-help${invalid ? ` invoice-series-${documentType}-error` : ""}`}
					value={fields[field.key]}
					onChange={event => {
						const value = typeSerial(fields[field.key], event.target.value, numberDigits)
						const changes: Record<string, string> = { [field.key]: value }
						// A new range starts unused, so the next number follows the starting one.
						if (numberDigits && field.key === "startNo" && fields.nextNo === fields.startNo)
							changes.nextNo = value
						setFields(current => ({ ...current, ...changes }))
						onDraftChange?.(changes)
						setError(null)
					}}
				/>
				<p id={`${id}-help`} className="text-muted-foreground text-xs leading-relaxed">
					{field.help}
					{numberDigits ? (
						<span className="text-foreground block tabular-nums">
							{serialCount(fields[field.key], numberDigits)}
						</span>
					) : null}
				</p>
			</div>
		)
	}

	const range = [fields.startNo, fields.endNo]
	const readyRange =
		digits && range.every(value => !serialError("Number", value, digits)) && range[0]! <= range[1]!

	return (
		<div className="space-y-5">
			<div className="text-muted-foreground space-y-1 text-sm">
				<p>Enter the {documentTitle.toLowerCase()} range registered to your company.</p>
				{digits ? <p>{serialGuide(digits)}</p> : null}
			</div>
			<fieldset disabled={saving} className="min-w-0 space-y-5">
				<legend className="sr-only">Client invoice numbering</legend>
				<div
					className={`grid min-w-0 grid-cols-1 gap-4 ${rangeOnly ? "sm:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-4"}`}
				>
					{NUMBER_FIELDS.map(renderField)}
					{/* Company invoices print the number alone. Only a branch series prints its prefix. */}
					{rangeOnly
						? null
						: renderField({
								key: "prefix",
								label: "Prefix (optional)",
								help: "Printed before the number, if you use one.",
							})}
				</div>
				{rangeOnly ? null : (
					<details
						className="border-t pt-4"
						open={registrationOpen}
						onToggle={event => setRegistrationOpen(event.currentTarget.open)}
					>
						<summary className="w-fit cursor-pointer text-sm font-medium">
							Client BIR references (optional)
						</summary>
						<div className="mt-4 space-y-4">
							<p className="text-muted-foreground text-xs leading-relaxed">
								Record existing client references only when applicable. Provider references are
								separate source information; entering either does not verify approval for this
								product.
							</p>
							<div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
								{REGISTRATION_FIELDS.map(renderField)}
							</div>
							<p className="text-muted-foreground text-xs leading-relaxed">
								Leave references blank when no applicable source document is available. Do not
								substitute references or issue dates from a different document.
							</p>
						</div>
					</details>
				)}
			</fieldset>
			{readyRange ? (
				<p className="text-sm">
					Your invoices will be numbered{" "}
					<span className="font-medium tabular-nums">{fields.startNo}</span> to{" "}
					<span className="font-medium tabular-nums">{fields.endNo}</span>.
				</p>
			) : null}
			<div ref={errorRef}>
				{error ? (
					<p
						id={`invoice-series-${documentType}-error`}
						role="alert"
						className="text-destructive text-xs"
					>
						{error.message}
					</p>
				) : null}
			</div>
			<div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
				<p className="text-muted-foreground text-xs leading-relaxed">
					Saving these settings does not register the client or grant BIR approval.
				</p>
				{saveRef ? null : (
					<Button type="button" disabled={saving} onClick={() => void saveSeries()}>
						{saving ? "Saving numbering…" : "Save invoice numbering"}
					</Button>
				)}
			</div>
		</div>
	)
}
