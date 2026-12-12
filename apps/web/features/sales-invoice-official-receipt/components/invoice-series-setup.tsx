"use client"

import { useEffect, useRef, useState } from "react"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { getApiErrorMessage } from "@/core/lib/api-error"

import {
	MAX_INVOICE_SERIAL,
	normalizeInvoiceNumbering,
	type InvoiceNumbering,
} from "../lib/invoice-numbering"
import { BranchSeriesSetup } from "./branch-series-setup"

type InvoiceSeriesSetupProps = {
	companyId: string
	documentType: InvoiceNumbering["documentType"]
	onSaved: (series: InvoiceNumbering) => void
	canConfigure: boolean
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
		help: "First serial number in the client's registered range.",
		numeric: true,
	},
	{
		key: "nextNo",
		label: "Next unused number",
		help: "Same as the starting number for a new range. Otherwise, the first number not yet issued.",
		numeric: true,
	},
	{
		key: "endNo",
		label: "Last allowed number",
		help: "Final serial number available in this range, not the last invoice already issued.",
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
		help: "Printed with the date issued. Leave blank when the permit has no validity date.",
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
}: {
	companyId: string
	documentType: InvoiceNumbering["documentType"]
	canConfigure: boolean
	onSeriesChange: (series: InvoiceNumbering | null) => void
}) {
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

	return (
		<section
			className="mt-5 space-y-4 rounded-lg border p-4"
			aria-labelledby="invoice-footer-title"
		>
			<div className="space-y-1">
				<h2 id="invoice-footer-title" className="text-sm font-semibold">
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
			) : missingSeries ? (
				<InvoiceSeriesSetup
					companyId={companyId}
					documentType={documentType}
					canConfigure={canConfigure}
					onSaved={series => {
						onSeriesChange(series)
						setLoadAttempt(value => value + 1)
					}}
				/>
			) : null}
			{current ? (
				<>
					<fieldset
						disabled={saving || !canConfigure}
						className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2"
					>
						<legend className="sr-only">Invoice footer registrations</legend>
						{FOOTER_FIELDS.map(field => {
							const key = field.key as keyof FooterFields
							const id = `invoice-footer-${documentType}-${key}`
							return (
								<div key={key} className="space-y-1.5">
									<Label htmlFor={id} className="text-xs">
										{field.label}
									</Label>
									<Input
										id={id}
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
		<section className="bg-background space-y-4 rounded-md border p-4">
			<div className="space-y-1">
				<h3 className="text-sm font-semibold">
					Set up{" "}
					{props.documentType === "service_invoice"
						? "service"
						: props.documentType === "commercial_invoice"
							? "commercial"
							: "sales"}{" "}
					invoice numbering
				</h3>
				<p className="text-muted-foreground text-xs leading-relaxed">
					No active numbering series is configured for this invoice type.
				</p>
			</div>
			<BranchSeriesSetup documentType={props.documentType} canConfigure={props.canConfigure} />
			{props.canConfigure ? (
				<InvoiceSeriesSetupForm key={`${props.companyId}:${props.documentType}`} {...props} />
			) : (
				<p className="text-muted-foreground text-sm">
					Ask your company administrator to configure invoice numbering before saving an invoice.
				</p>
			)}
		</section>
	)
}

function InvoiceSeriesSetupForm({ companyId, documentType, onSaved }: InvoiceSeriesSetupProps) {
	const [fields, setFields] = useState(EMPTY_FIELDS)
	const [saving, setSaving] = useState(false)
	const [registrationOpen, setRegistrationOpen] = useState(false)
	const [error, setError] = useState<{ field?: Field["key"]; message: string } | null>(null)
	const request = useRef<AbortController | null>(null)
	const mounted = useRef(false)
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

	async function saveSeries() {
		if (request.current) return
		setError(null)
		for (const field of NUMBER_FIELDS) {
			const value = fields[field.key].trim()
			let message: string | undefined
			if (!/^\d+$/.test(value))
				message = `Enter a whole number for ${field.label.toLowerCase()} (digits only).`
			else if (Number(value) < 1)
				message = `${field.label} must be at least 1. Leading zeros do not change the number; 00000 is zero.`
			else if (!Number.isSafeInteger(Number(value)) || Number(value) > MAX_INVOICE_SERIAL)
				message = `${field.label} cannot exceed 999,999,999,999.`
			if (message) {
				setError({ field: field.key, message })
				return
			}
		}
		const startNo = Number(fields.startNo.trim())
		const nextNo = Number(fields.nextNo.trim())
		const endNo = Number(fields.endNo.trim())
		if (startNo > endNo) {
			setError({ field: "endNo", message: "Starting number cannot exceed the last number." })
			return
		}
		if (nextNo < startNo) {
			setError({
				field: "nextNo",
				message: "Next unused number cannot be lower than the starting number.",
			})
			return
		}
		if (nextNo > endNo) {
			setError({
				field: "nextNo",
				message:
					"Next unused number exceeds the last number. This range has no unused numbers; check the range or set up a new one.",
			})
			return
		}
		const footerError = footerReferenceError(fields)
		if (footerError) {
			setRegistrationOpen(true)
			setError(footerError)
			return
		}
		if (
			fields.dateIssued &&
			(!/^\d{4}-\d{2}-\d{2}$/.test(fields.dateIssued) ||
				Number.isNaN(Date.parse(fields.dateIssued)) ||
				new Date(fields.dateIssued).toISOString().slice(0, 10) !== fields.dateIssued)
		) {
			setRegistrationOpen(true)
			setError({ field: "dateIssued", message: "Enter a valid client PTU issue date." })
			return
		}
		if (fields.dateIssued && !fields.ptuNo.trim()) {
			setRegistrationOpen(true)
			setError({
				field: "ptuNo",
				message: "Enter the client's PTU number for this issue date, or leave the PTU date blank.",
			})
			return
		}

		const controller = new AbortController()
		const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)])
		request.current = controller
		setSaving(true)
		try {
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
			if (!mounted.current || controller.signal.aborted) return
			if (signal.aborted) throw signal.reason
			if (!response.ok && response.status !== 409) {
				setError({
					message: getApiErrorMessage(
						payload,
						"Unable to save invoice numbering. Please try again."
					),
				})
				return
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
				return
			}
			// A conflict or incomplete save response does not prove a usable series
			// exists. Verify once, within the original request deadline.
			const verification = await fetch(
				`/api/setup/document-series/resolve?documentType=${documentType}`,
				{ cache: "no-store", signal }
			)
			const verifiedPayload: unknown = await verification.json().catch(() => null)
			if (!mounted.current || controller.signal.aborted) return
			if (signal.aborted) throw signal.reason
			if (!verification.ok) {
				setError({
					message: getApiErrorMessage(
						verifiedPayload,
						"Unable to verify invoice numbering. Please try again."
					),
				})
				return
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
				return
			}
			onSaved(verifiedSeries)
		} catch {
			if (mounted.current && !controller.signal.aborted)
				setError({
					message: "Unable to save invoice numbering. Check your connection and try again.",
				})
		} finally {
			if (request.current === controller) request.current = null
			if (mounted.current && !controller.signal.aborted) setSaving(false)
		}
	}

	function renderField(field: Field) {
		const id = `invoice-series-${documentType}-${field.key}`
		const invalid = error?.field === field.key
		return (
			<div key={field.key} className="space-y-1.5">
				<Label htmlFor={id} className="text-xs">
					{field.label}
				</Label>
				<Input
					id={id}
					type={field.type ?? "text"}
					inputMode={field.numeric ? "numeric" : undefined}
					aria-invalid={invalid || undefined}
					aria-describedby={`${id}-help${invalid ? ` invoice-series-${documentType}-error` : ""}`}
					value={fields[field.key]}
					onChange={event => {
						setFields(current => ({ ...current, [field.key]: event.target.value }))
						setError(null)
					}}
				/>
				<p id={`${id}-help`} className="text-muted-foreground text-xs leading-relaxed">
					{field.help}
				</p>
			</div>
		)
	}

	return (
		<div className="space-y-4">
			<p className="text-muted-foreground text-xs leading-relaxed">
				Use the actual {documentTitle.toLowerCase()} range registered to this client. Starting ≤
				next unused ≤ last. Leading zeros are accepted: 00001 means 1.
			</p>
			<fieldset disabled={saving} className="min-w-0 space-y-4">
				<legend className="sr-only">Client invoice numbering</legend>
				<div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
					{NUMBER_FIELDS.map(renderField)}
					{renderField({
						key: "prefix",
						label: "Prefix (optional)",
						help: "Use the prefix assigned to this series, if any.",
					})}
				</div>
				<details
					className="rounded-md border p-3"
					open={registrationOpen}
					onToggle={event => setRegistrationOpen(event.currentTarget.open)}
				>
					<summary className="cursor-pointer text-xs font-medium">
						Client BIR references (optional)
					</summary>
					<div className="mt-3 space-y-4">
						<p className="text-muted-foreground text-xs leading-relaxed">
							Record existing client references only when applicable. Provider references are
							separate source information; entering either does not verify approval for this
							product.
						</p>
						<div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
							{REGISTRATION_FIELDS.map(renderField)}
						</div>
						<p className="text-muted-foreground text-xs leading-relaxed">
							Leave references blank when no applicable source document is available. Do not
							substitute references or issue dates from a different document.
						</p>
					</div>
				</details>
			</fieldset>
			{error ? (
				<p
					id={`invoice-series-${documentType}-error`}
					role="alert"
					className="text-destructive text-xs"
				>
					{error.message}
				</p>
			) : null}
			<p className="text-muted-foreground text-xs leading-relaxed">
				Saving these settings does not register the client or grant BIR approval.
			</p>
			<Button type="button" disabled={saving} onClick={() => void saveSeries()}>
				{saving ? "Saving numbering…" : "Save invoice numbering"}
			</Button>
		</div>
	)
}
