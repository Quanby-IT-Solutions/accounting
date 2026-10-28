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
	atpNo: "",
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
		key: "atpNo",
		label: "Client ATP no. (if applicable)",
		help: "Authority to Print for the client's manual or loose-leaf invoices. Leave blank if it does not apply to this series.",
	},
	{
		key: "ptuNo",
		label: "Client POS PTU no. (if applicable)",
		help: "Permit to Use for the client's POS installation. The supplier applies on the client's behalf.",
	},
	{
		key: "dateIssued",
		label: "Client PTU issue date (optional)",
		help: "Copy the date from the client's PTU, not the supplier's accreditation or the account creation date.",
		type: "date",
	},
]

export function InvoiceSeriesSetup(props: InvoiceSeriesSetupProps) {
	return (
		<section className="bg-background space-y-4 rounded-md border p-4">
			<div className="space-y-1">
				<h3 className="text-sm font-semibold">
					Set up {props.documentType === "service_invoice" ? "service" : "sales"} invoice numbering
				</h3>
				<p className="text-muted-foreground text-xs leading-relaxed">
					No active numbering series is configured for this invoice type.
				</p>
			</div>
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
	const documentTitle = documentType === "service_invoice" ? "Service Invoice" : "Sales Invoice"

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
					atpNo: fields.atpNo.trim() || undefined,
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
							These references belong to the client. Supplier accreditation is managed separately by
							the system provider. ATP and POS PTU are different authorizations; both are not
							required for every series.
						</p>
						<div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
							{REGISTRATION_FIELDS.map(renderField)}
						</div>
						<p className="text-muted-foreground text-xs leading-relaxed">
							CAS registration uses an Acknowledgment Certificate (AC) instead of a new PTU. Leave
							ATP/PTU blank when they do not apply; do not put an AC number in these fields.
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
