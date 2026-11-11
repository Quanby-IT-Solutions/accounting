"use client"

import { useState, type ReactNode } from "react"

import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/core/components/ui/card"
import { Checkbox } from "@/core/components/ui/checkbox"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { Textarea } from "@/core/components/ui/textarea"
import {
	BIR_2307_MAX_EVIDENCE_REFERENCE_LENGTH,
	calculateBir2307Totals,
	isBir2307RowEntered,
	type Bir2307FormData,
} from "@/app/(site)/(workspace)/accounting/bir-forms/2307-model"

import type { Bir2307Direction } from "../api/use-bir-2307"
import { bir2307MonthlyLabels } from "../lib/certificate-period"

type Props = {
	open: boolean
	direction: Bir2307Direction
	form: Bir2307FormData
	onFormChange: (value: Bir2307FormData) => void
	reference: string
	onReferenceChange: (value: string) => void
	internalNumber: string | null
	statusLabel: string
	quarter: number
	prepared: boolean
	sourceRefreshPending?: boolean
	previewOnly?: boolean
	financialRowsLocked?: boolean
	readOnly: boolean
	canWrite: boolean
	busy: boolean
	isPreparing: boolean
	onOpenChange: (open: boolean) => void
	onSave: () => void
	onDownload: () => void
	onStatus: (status: "reviewed" | "finalized" | "submitted" | "voided") => void
	status: string
	preparationControls: ReactNode
	errors: Record<string, string>
	error: string | null
	notice: string | null
	previewSource: string
	blankPreviewSource: string
	previewError: string | null
	onRetryPreview: () => void
}
const blankRow = () => ({
	incomePayment: "",
	atc: "",
	firstMonth: "",
	secondMonth: "",
	thirdMonth: "",
	taxWithheld: "",
})
const money = (value: number) =>
	Number.isFinite(value)
		? new Intl.NumberFormat("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
				value
			)
		: "Review amount"
function safeTotals(rows: Bir2307FormData["incomeRows"]) {
	try {
		return calculateBir2307Totals(rows)
	} catch {
		return { firstMonth: NaN, secondMonth: NaN, thirdMonth: NaN, total: NaN, taxWithheld: NaN }
	}
}

export function Bir2307Modal(props: Props) {
	const { form, direction, prepared, readOnly, busy } = props
	const [fullscreen, setFullscreen] = useState(false)
	const monthlyLabels = bir2307MonthlyLabels(props.quarter)
	function update<Key extends keyof Bir2307FormData>(key: Key, value: Bir2307FormData[Key]) {
		if (readOnly || busy || !prepared) return
		if (props.financialRowsLocked && (key === "incomeRows" || key === "businessRows")) return
		props.onFormChange({
			...form,
			[key]: value,
			...(key === "ewtConfirmed" ? {} : { ewtConfirmed: false }),
		})
	}
	function control(
		key: keyof Bir2307FormData,
		label: string,
		options: { readOnly?: boolean; type?: "date" | "text" } = {}
	) {
		return (
			<div className="min-w-0 space-y-1.5">
				<Label htmlFor={`cwt-${key}`}>{label}</Label>
				<Input
					id={`cwt-${key}`}
					type={options.type ?? "text"}
					value={String(form[key] ?? "")}
					readOnly={options.readOnly}
					aria-invalid={Boolean(props.errors[key])}
					onChange={event => update(key, event.target.value as never)}
				/>
				{props.errors[key] ? <p className="text-destructive text-xs">{props.errors[key]}</p> : null}
			</div>
		)
	}
	function party(side: "payee" | "payor") {
		const own = direction === "sales" ? side === "payee" : side === "payor"
		return (
			<section className="space-y-3 border-t pt-4">
				<h3 className="font-semibold">
					{side === "payee" ? "Payee / income recipient" : "Payor / withholding agent"}
					{own ? " — your company" : ""}
				</h3>
				<div className="grid gap-3 sm:grid-cols-2">
					{control(`${side}Name`, "Registered name", { readOnly: own })}
					{control(`${side}Tin`, "TIN including branch code", { readOnly: own })}
					{control(`${side}Address`, "Registered address", { readOnly: own })}
					{control(`${side}ZipCode`, "ZIP code", { readOnly: own })}
					{side === "payee"
						? control("payeeForeignAddress", "Foreign address (if applicable)", { readOnly: own })
						: null}
				</div>
				{own ? (
					<p className="text-muted-foreground text-xs">
						Registered details come from this workspace’s Company Profile. Update that profile if a
						correction is needed.
					</p>
				) : null}
			</section>
		)
	}
	function rows(key: "incomeRows" | "businessRows", title: string) {
		const totals = safeTotals(form[key])
		const enteredRows = form[key].filter(isBir2307RowEntered)
		const unknown = (field: "firstMonth" | "secondMonth" | "thirdMonth" | "taxWithheld") =>
			props.previewOnly && (!enteredRows.length || enteredRows.some(row => !row[field].trim()))
		return (
			<section className="min-w-0 space-y-3 border-t pt-4">
				{props.financialRowsLocked && !props.previewOnly && key === "incomeRows" ? (
					<p className="text-muted-foreground text-xs">
						Financial rows come from reviewed posted book lines. Change and regenerate the book
						allocations above, or explicitly apply manual amounts before editing these rows.
					</p>
				) : null}
				<fieldset disabled={props.financialRowsLocked} className="min-w-0 space-y-3">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<h3 className="font-semibold">{title}</h3>
						<Button
							type="button"
							variant="outline"
							size="sm"
							disabled={form[key].length >= 10}
							onClick={() => update(key, [...form[key], blankRow()])}
						>
							Add {key === "incomeRows" ? "income" : "business tax"} row
						</Button>
					</div>
					<p className="text-muted-foreground text-xs">
						{props.previewOnly
							? "Known values come from saved transactions. Missing withholding facts stay blank until the source records are completed."
							: "Enter the actual ATC, monthly income payments and tax withheld from supporting records. No tax rate is inferred."}
					</p>
					<div className="overflow-x-auto rounded-lg border">
						<table className="w-full min-w-[760px] text-left text-xs">
							<thead className="bg-muted/50">
								<tr>
									{[
										"Nature of income payment",
										"ATC",
										...monthlyLabels,
										"Quarter total",
										"Tax withheld",
										"",
									].map((label, index) => (
										<th key={index} className="p-2">
											{label}
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								{form[key].map((row, rowIndex) => (
									<tr key={rowIndex} className="border-t align-top">
										{(
											["incomePayment", "atc", "firstMonth", "secondMonth", "thirdMonth"] as const
										).map(field => (
											<td key={field} className="p-1.5">
												<Input
													aria-label={`${title}, row ${rowIndex + 1}, ${field === "incomePayment" ? "Nature of income payment" : field === "atc" ? "ATC" : monthlyLabels[["firstMonth", "secondMonth", "thirdMonth"].indexOf(field)]}`}
													className={field === "incomePayment" ? "min-w-44" : "min-w-24"}
													value={row[field]}
													inputMode={field.includes("Month") ? "decimal" : undefined}
													onChange={event =>
														update(
															key,
															form[key].map((value, index) =>
																index === rowIndex
																	? { ...value, [field]: event.target.value }
																	: value
															)
														)
													}
												/>
											</td>
										))}
										<td className="p-3 text-right tabular-nums">
											{props.previewOnly &&
											[row.firstMonth, row.secondMonth, row.thirdMonth].some(value => !value.trim())
												? "—"
												: money(safeTotals([row]).total)}
										</td>
										<td className="p-1.5">
											<Input
												aria-label={`${title}, row ${rowIndex + 1}, Tax withheld`}
												className="min-w-28"
												inputMode="decimal"
												value={row.taxWithheld}
												onChange={event =>
													update(
														key,
														form[key].map((value, index) =>
															index === rowIndex
																? { ...value, taxWithheld: event.target.value }
																: value
														)
													)
												}
											/>
										</td>
										<td className="p-1.5">
											<Button
												type="button"
												variant="ghost"
												size="sm"
												aria-label={`Remove ${key} row ${rowIndex + 1}`}
												onClick={() =>
													update(
														key,
														form[key].filter((_, index) => index !== rowIndex)
													)
												}
											>
												Remove
											</Button>
										</td>
									</tr>
								))}
								{!form[key].length ? (
									<tr>
										<td colSpan={8} className="text-muted-foreground p-4">
											No rows in this section. Add a row only when applicable.
										</td>
									</tr>
								) : null}
							</tbody>
							<tfoot className="bg-muted/30 border-t">
								<tr>
									<th colSpan={2} className="p-3">
										Section total
									</th>
									<td className="p-3 tabular-nums">
										{unknown("firstMonth") ? "—" : money(totals.firstMonth)}
									</td>
									<td className="p-3 tabular-nums">
										{unknown("secondMonth") ? "—" : money(totals.secondMonth)}
									</td>
									<td className="p-3 tabular-nums">
										{unknown("thirdMonth") ? "—" : money(totals.thirdMonth)}
									</td>
									<td className="p-3 tabular-nums">
										{unknown("firstMonth") || unknown("secondMonth") || unknown("thirdMonth")
											? "—"
											: money(totals.total)}
									</td>
									<td className="p-3 tabular-nums">
										{unknown("taxWithheld") ? "—" : money(totals.taxWithheld)}
									</td>
									<td />
								</tr>
							</tfoot>
						</table>
					</div>
				</fieldset>
			</section>
		)
	}
	return (
		<Dialog
			open={props.open}
			onOpenChange={value => {
				if (!busy || props.isPreparing) props.onOpenChange(value)
			}}
		>
			<DialogContent
				className={
					fullscreen
						? "flex h-dvh max-h-dvh w-screen max-w-none flex-col rounded-none p-0 sm:max-w-none"
						: "flex h-[94dvh] max-h-[94dvh] w-[97vw] max-w-[97vw] flex-col p-0 sm:max-w-[97vw]"
				}
			>
				<DialogHeader className="shrink-0 border-b px-4 py-4 pr-10 sm:px-6">
					<DialogTitle>
						BIR Form 2307 —{" "}
						{direction === "sales" ? "Received from customers" : "Issued to suppliers"}
					</DialogTitle>
					<DialogDescription>
						Certificate of Creditable Tax Withheld at Source. Saving or downloading does not file a
						tax return or post a journal entry.
					</DialogDescription>
				</DialogHeader>
				<div className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
					<div className="min-w-0 space-y-5">
						{props.preparationControls}
						{props.error ? (
							<p role="alert" className="text-destructive rounded-lg border p-3 text-sm">
								{props.error}
							</p>
						) : null}
						{props.notice ? (
							<p role="status" className="bg-muted/30 rounded-lg border p-3 text-sm">
								{props.notice}
							</p>
						) : null}
						{Object.keys(props.errors).length ? (
							<div
								role="alert"
								className="text-destructive space-y-2 rounded-lg border p-3 text-sm"
							>
								<p className="font-medium">Review these certificate details:</p>
								<ul className="list-disc space-y-1 pl-4">
									{Object.entries(props.errors).map(([key, value]) => (
										<li key={key}>{value}</li>
									))}
								</ul>
							</div>
						) : null}
						<div className="flex flex-wrap items-center gap-2">
							<Badge variant="outline">{props.statusLabel}</Badge>
							{props.internalNumber ? (
								<span className="text-muted-foreground text-xs break-all">
									Internal reference: {props.internalNumber}
								</span>
							) : null}
						</div>
						{readOnly ? (
							<p className="text-muted-foreground text-sm">
								{props.previewOnly
									? "This preview shows saved transaction facts. No certificate has been saved."
									: "This certificate is read-only. Its saved fields and source links are preserved."}
							</p>
						) : null}
						<fieldset disabled={!prepared || busy || readOnly} className="min-w-0 space-y-5">
							<div className="grid gap-3 sm:grid-cols-2">
								<div className="space-y-1.5">
									<Label htmlFor="cwt-certificate-reference">
										Certificate / control reference (optional)
									</Label>
									<Input
										id="cwt-certificate-reference"
										value={props.reference}
										onChange={event => props.onReferenceChange(event.target.value)}
									/>
									<p className="text-muted-foreground text-xs">
										Use an existing reference if supplied. The system’s internal reference is
										separate.
									</p>
								</div>
								<div className="space-y-1.5">
									<Label>Certificate period</Label>
									<p className="rounded-md border p-2.5 text-sm tabular-nums">
										{form.periodFrom || "—"} to {form.periodTo || "—"}
									</p>
								</div>
							</div>
							{party("payee")}
							{party("payor")}
							{rows("incomeRows", "Income payments subject to expanded withholding")}
							{rows("businessRows", "Money payments subject to withholding of business tax")}
							<section className="space-y-4 border-t pt-4">
								<h3 className="font-semibold">Signatories and accreditation (when applicable)</h3>
								{(["payor", "payee"] as const).map(side => (
									<div key={side} className="space-y-3 rounded-lg border p-3">
										<h4 className="text-sm font-medium">
											{side === "payor" ? "Payor / withholding agent" : "Payee / conforme"}
										</h4>
										<div className="grid gap-3 sm:grid-cols-2">
											{control(`${side}SignatoryName`, "Name")}
											{control(`${side}SignatoryTitle`, "Position / title")}
											{control(`${side}SignatoryTin`, "Signatory TIN")}
											{control(`${side}AccreditationNo`, "Accreditation number (if applicable)")}
											{control(`${side}AccreditationIssuedAt`, "Accreditation issue date", {
												type: "date",
											})}
											{control(`${side}AccreditationExpiresAt`, "Accreditation expiry date", {
												type: "date",
											})}
										</div>
									</div>
								))}
							</section>
							<section className="space-y-3 border-t pt-4">
								<h3 className="font-semibold">Supporting evidence and review</h3>
								<Label htmlFor="cwt-evidence">Supporting document reference or review note</Label>
								<Textarea
									id="cwt-evidence"
									maxLength={BIR_2307_MAX_EVIDENCE_REFERENCE_LENGTH}
									value={form.evidenceReference}
									onChange={event => update("evidenceReference", event.target.value)}
									placeholder={
										direction === "sales"
											? "Identify the received customer certificate or supporting evidence."
											: "Identify the supplier payment / EWT working paper supporting these amounts."
									}
								/>
								<label className="flex items-start gap-2 text-sm">
									<Checkbox
										checked={form.ewtConfirmed}
										onCheckedChange={value => update("ewtConfirmed", value === true)}
										aria-label="Confirm actual creditable withholding details reviewed"
									/>
									<span>
										I checked the actual creditable withholding, ATCs, monthly amounts and parties
										against supporting evidence. Invoice VAT or a generic withholding adjustment
										alone does not establish these amounts.
									</span>
								</label>
							</section>
						</fieldset>
					</div>
					<Card className="h-fit min-w-0 xl:sticky xl:top-0">
						<CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
							<CardTitle>Official PDF preview</CardTitle>
							<div className="flex gap-2">
								<Button type="button" variant="outline" size="sm" onClick={props.onRetryPreview}>
									Reload PDF preview
								</Button>
								<Button
									type="button"
									variant="outline"
									size="sm"
									onClick={() => setFullscreen(value => !value)}
								>
									{fullscreen ? "Exit fullscreen" : "Fullscreen"}
								</Button>
							</div>
						</CardHeader>
						<CardContent>
							{props.previewError ? (
								<p role="alert" className="text-destructive mb-3 rounded-lg border p-3 text-sm">
									{props.previewError}
								</p>
							) : null}
							{props.previewSource ? (
								<iframe
									title="Official BIR Form 2307 PDF preview"
									src={props.previewSource}
									className={
										fullscreen
											? "h-[calc(100dvh-220px)] min-h-80 w-full"
											: "h-[66dvh] min-h-80 w-full"
									}
								/>
							) : (
								<p role="status" className="text-muted-foreground py-6 text-sm">
									{props.previewError
										? "Reload the PDF template to try again."
										: "Loading the official PDF template…"}
								</p>
							)}
						</CardContent>
					</Card>
				</div>
				<DialogFooter className="shrink-0 flex-wrap border-t px-4 py-3 sm:px-6">
					<Button
						type="button"
						variant="outline"
						disabled={busy && !props.isPreparing}
						onClick={() => props.onOpenChange(false)}
					>
						Close
					</Button>
					{props.blankPreviewSource ? (
						<Button
							type="button"
							variant="outline"
							render={<a href={props.blankPreviewSource} download="bir-2307-blank.pdf" />}
						>
							Blank PDF
						</Button>
					) : null}
					<Button
						type="button"
						variant="secondary"
						disabled={!prepared || busy || readOnly || props.sourceRefreshPending}
						onClick={props.onSave}
					>
						Save draft
					</Button>
					{props.canWrite && props.internalNumber && props.status === "draft" ? (
						<Button
							type="button"
							variant="outline"
							disabled={busy || !prepared || props.sourceRefreshPending}
							onClick={() => props.onStatus("reviewed")}
						>
							Mark reviewed
						</Button>
					) : null}
					{props.canWrite && props.status === "reviewed" ? (
						<Button
							type="button"
							variant="outline"
							disabled={busy}
							onClick={() => props.onStatus("finalized")}
						>
							Finalize certificate
						</Button>
					) : null}
					{props.canWrite && props.status === "finalized" ? (
						<Button
							type="button"
							variant="outline"
							disabled={busy}
							onClick={() => props.onStatus("submitted")}
						>
							Record as {direction === "sales" ? "received" : "issued"}
						</Button>
					) : null}
					{props.canWrite && props.internalNumber && props.status !== "voided" ? (
						<Button
							type="button"
							variant="ghost"
							disabled={busy}
							onClick={() => props.onStatus("voided")}
						>
							Void
						</Button>
					) : null}
					<Button
						type="button"
						disabled={
							!prepared ||
							busy ||
							props.status === "voided" ||
							props.sourceRefreshPending ||
							props.previewOnly
						}
						onClick={props.onDownload}
					>
						{busy ? "Working…" : readOnly ? "Download PDF" : "Save & download PDF"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	)
}
