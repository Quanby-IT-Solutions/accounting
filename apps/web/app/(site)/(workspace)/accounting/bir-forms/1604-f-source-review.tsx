"use client"

import { z } from "zod"

import { fwtCents, fwtMoney } from "@repo/contracts/bir-0619f"
import {
	AF_STREAMS,
	AfDebitExclusionSchema,
	AfExternalIncomeSchema,
	AfPaymentReviewSchema,
	afQuarter,
	type AfIdentity,
	type AfReview,
} from "@repo/contracts/bir-1604f"

import { Button } from "@/core/components/ui/button"
import type { V1Outputs } from "@/services/orpc/contract-types"

type State = V1Outputs["birForms"]["afState"]
export type AnnualReviewDraft = Omit<
	AfReview,
	"completenessConfirmed" | "remittancePresentationConfirmed" | "quarters"
> & {
	completenessConfirmed: boolean
	remittancePresentationConfirmed: boolean
	quarters: (Omit<AfReview["quarters"][number], "penaltiesConfirmed"> & {
		penaltiesConfirmed: boolean
	})[]
}
const str = (v: unknown) => String(v ?? "")
const obj = (v: unknown) => (v ?? {}) as Record<string, unknown>
const inputClass = "h-9 w-full rounded-md border bg-background px-2 text-sm"
export function initialAnnualReview(state: State): AnnualReviewDraft {
	const supplierIds = [...new Set(state.events.map(e => Number(e.supplierId)))]
	const events = state.events.map(e => {
		const rule = obj(obj(e.snapshot).rule),
			q = state.quarterReviews.find(r => r.eventId === e.id),
			evidence = obj(q?.evidence)
		return {
			eventId: Number(e.id),
			eventHash: str(e.eventHash),
			destination: (str(q?.destination) ||
				(rule.category === "WB"
					? "1602Q"
					: "1601-FQ")) as AfReview["events"][number]["destination"],
			treatment: (str(evidence.treatment) || "regular") as AfReview["events"][number]["treatment"],
			legalBasis: str(evidence.legalBasis || rule.legalBasis),
			reliefEvidence: [
				evidence.treatyArticle,
				evidence.residencyEvidence,
				evidence.eligibilityEvidence,
			]
				.filter(Boolean)
				.join("; "),
			certificateReference: "",
			benefitAmount: "0.00",
			grossedUpValue: "0.00",
			valuationEvidence: "",
			nonRankAndFileConfirmed: false,
		}
	})
	return {
		payees: supplierIds.map(supplierId => {
			const p = state.payees.find(p => p.id === supplierId),
				digits = str(p?.tin).replace(/\D/g, "")
			return {
				supplierId,
				identity: {
					tin: digits.slice(0, 9),
					branchCode: digits.slice(9).padStart(5, "0"),
					registeredName: str(p?.name),
					lastName: "",
					firstName: "",
					middleName: "",
					status: "" as AfIdentity["status"],
					address: str(p?.address),
					evidenceReference: "",
				},
			}
		}),
		events,
		externalIncome: [],
		payments: [],
		debitExclusions: [],
		additionalSheets: 0,
		quarters: AF_STREAMS.flatMap(stream =>
			[1, 2, 3, 4].map(quarter => {
				const included = state.events.filter(
					e =>
						events.find(r => r.eventId === e.id)?.destination === stream &&
						afQuarter(str(e.recognitionDate)) === quarter
				)
				return {
					stream,
					quarter,
					status: included.length ? ("complete" as const) : ("nil" as const),
					returnTax: fwtMoney(included.reduce((sum, e) => sum + fwtCents(e.taxWithheld), 0n)),
					returnReference: "",
					evidenceReference: "",
					differenceExplanation: "",
					penaltiesConfirmed: false,
				}
			})
		),
		completenessConfirmed: false,
		remittancePresentationConfirmed: false,
	}
}
function Field({
	label,
	value,
	change,
	disabled = false,
}: {
	label: string
	value: string
	change: (value: string) => void
	disabled?: boolean
}) {
	return (
		<label className="grid gap-1 text-sm">
			{label}
			<input
				aria-label={label}
				className={inputClass}
				value={value}
				onChange={e => change(e.target.value)}
				disabled={disabled}
			/>
		</label>
	)
}
export function AnnualSourceReview({
	state,
	value,
	onChange,
	onError,
}: {
	state: State
	value: AnnualReviewDraft
	onChange: (v: AnnualReviewDraft) => void
	onError: (message: string) => void
}) {
	const update = (v: AnnualReviewDraft) =>
		onChange({ ...v, completenessConfirmed: false, remittancePresentationConfirmed: false })
	const updatePayee = (index: number, identity: AfIdentity) =>
		update({ ...value, payees: value.payees.map((p, i) => (i === index ? { ...p, identity } : p)) })
	const updateEvent = (index: number, changes: Partial<AfReview["events"][number]>) =>
		update({
			...value,
			events: value.events.map((e, i) => (i === index ? { ...e, ...changes } : e)),
		})
	return (
		<div className="space-y-5">
			<p className="text-sm">
				{state.events.length} classified income events. Review all four quarters, including nil
				activity. Source Documents and Books are reconciled through the posted withholding register.
			</p>
			<details open className="rounded border p-3">
				<summary className="cursor-pointer font-medium">Payee identity</summary>
				<div className="mt-3 space-y-4">
					{value.payees.map((p, index) => (
						<div key={p.supplierId} className="grid gap-3 rounded border p-3 sm:grid-cols-2">
							<p className="font-medium sm:col-span-2">
								Supplier {p.supplierId}: {str(state.payees.find(s => s.id === p.supplierId)?.name)}
							</p>
							{(
								[
									["tin", "Payee TIN"],
									["branchCode", "Payee branch"],
									["registeredName", "Registered name"],
									["lastName", "Last name"],
									["firstName", "First name"],
									["middleName", "Middle name"],
									["address", "Payee address"],
									["evidenceReference", "Identity and residence evidence"],
								] as const
							).map(([key, label]) => (
								<Field
									key={key}
									label={`${label} (${p.supplierId})`}
									value={p.identity[key]}
									change={v => updatePayee(index, { ...p.identity, [key]: v })}
								/>
							))}
							<label className="grid gap-1 text-sm">
								Residence / nationality status ({p.supplierId})
								<select
									aria-label={`Payee status (${p.supplierId})`}
									className={inputClass}
									value={p.identity.status}
									onChange={e =>
										updatePayee(index, {
											...p.identity,
											status: e.target.value as AfIdentity["status"],
										})
									}
								>
									<option value="">Choose verified status</option>
									{[
										"A - Philippine citizen",
										"B - Resident alien",
										"C - Nonresident individual, engaged",
										"D - Nonresident individual, not engaged",
										"E - Domestic corporation",
										"F - Resident foreign corporation",
										"G - Nonresident foreign corporation",
									].map(s => (
										<option key={s} value={s[0]}>
											{s}
										</option>
									))}
								</select>
							</label>
						</div>
					))}
					{!value.payees.length && (
						<p className="text-sm">
							No native payees in this year. Confirm coverage below or import reviewed external
							income.
						</p>
					)}
				</div>
			</details>
			<details className="rounded border p-3">
				<summary className="cursor-pointer font-medium">Income classification and evidence</summary>
				<div className="mt-3 space-y-3">
					{value.events.map((e, index) => {
						const source = state.events.find(s => s.id === e.eventId),
							rule = obj(obj(source?.snapshot).rule)
						return (
							<div key={e.eventId} className="grid gap-3 rounded border p-3 sm:grid-cols-2">
								<p className="sm:col-span-2">
									Event {e.eventId} · {str(source?.recognitionDate)} · {str(rule.incomeAtc)} · Base{" "}
									{str(source?.taxBase)} · Tax {str(source?.taxWithheld)}
								</p>
								<label>
									Destination
									<select
										aria-label={`Destination (${e.eventId})`}
										className={inputClass}
										value={e.destination}
										onChange={v =>
											updateEvent(index, { destination: v.target.value as typeof e.destination })
										}
									>
										{AF_STREAMS.filter(s => s !== "exempt").map(s => (
											<option key={s}>{s}</option>
										))}
									</select>
								</label>
								<label>
									Treatment
									<select
										aria-label={`Treatment (${e.eventId})`}
										className={inputClass}
										value={e.treatment}
										onChange={v =>
											updateEvent(index, { treatment: v.target.value as typeof e.treatment })
										}
									>
										{["regular", "treaty", "special_law"].map(s => (
											<option key={s}>{s}</option>
										))}
									</select>
								</label>
								{(
									[
										["legalBasis", "Legal basis"],
										["reliefEvidence", "Relief eligibility evidence"],
										["certificateReference", "2306 certificate reference"],
									] as const
								).map(([key, label]) => (
									<Field
										key={key}
										label={`${label} (${e.eventId})`}
										value={e[key]}
										change={v => updateEvent(index, { [key]: v })}
									/>
								))}
								{e.destination === "1603Q" &&
									(
										[
											["benefitAmount", "Approved monetary benefit"],
											["grossedUpValue", "Approved grossed-up base"],
											["valuationEvidence", "Employee classification and valuation evidence"],
										] as const
									).map(([key, label]) => (
										<Field
											key={key}
											label={`${label} (${e.eventId})`}
											value={e[key]}
											change={v => updateEvent(index, { [key]: v })}
										/>
									))}
								{e.destination === "1603Q" && (
									<label className="flex items-start gap-2 text-sm">
										<input
											type="checkbox"
											checked={e.nonRankAndFileConfirmed}
											onChange={v =>
												updateEvent(index, { nonRankAndFileConfirmed: v.target.checked })
											}
										/>
										Verified non-rank-and-file employee
									</label>
								)}
							</div>
						)
					})}
				</div>
			</details>
			<details className="rounded border p-3">
				<summary className="cursor-pointer font-medium">
					External income and additional BIR payments
				</summary>
				<p className="my-2 text-sm">
					Import reviewed interest, fringe-benefit or exempt-income workpapers, or additional BIR
					payment references. Additional payments must identify posted FWT liability lines. Do not
					import native events again.
				</p>
				<div className="flex flex-wrap gap-3">
					<Button
						type="button"
						variant="outline"
						onClick={() => {
							const template = {
								externalIncome: [],
								payments: [],
								debitExclusions: [],
								instructions:
									"Use the annual workpaper contract: each income row needs key, stream, date, payee (TIN, five-digit branch, status, structured names, address, evidence), ATC, nature, base, rate, tax, treatment, legalBasis, reliefEvidence, certificateReference, benefitAmount, grossedUpValue, valuationEvidence, nonRankAndFileConfirmed (fringe only), evidenceReference, ledgerReconciliation, subjectToIncomeTaxConfirmed (Schedule 6 only), externalOnlyConfirmed. Payment rows need journalLineId, optional penaltyJournalLineId, stream, quarter, reference, evidenceReference. debitExclusions rows need journalLineId, reason (other_year or non_remittance), explanation, evidenceReference.",
							}
							const url = URL.createObjectURL(
									new Blob([JSON.stringify(template, null, 2)], { type: "application/json" })
								),
								a = document.createElement("a")
							a.href = url
							a.download = "1604F-external-workpaper-template.json"
							a.click()
							setTimeout(() => URL.revokeObjectURL(url), 1000)
						}}
					>
						Download workpaper template
					</Button>
					<label className="text-sm">
						Import reviewed workpaper
						<input
							aria-label="Import reviewed annual workpaper"
							type="file"
							accept=".json,application/json"
							onChange={async e => {
								const file = e.target.files?.[0]
								if (!file) return
								try {
									if (file.size > 5_000_000) throw new Error("The workpaper exceeds 5 MB.")
									const packet = z
										.object({
											externalIncome: z.array(AfExternalIncomeSchema).max(10000),
											payments: z.array(AfPaymentReviewSchema).max(10000),
											debitExclusions: z.array(AfDebitExclusionSchema).max(10000).default([]),
										})
										.parse(JSON.parse(await file.text()))
									update({ ...value, ...packet })
								} catch (error) {
									onError(error instanceof Error ? error.message : "Invalid workpaper.")
								}
								e.target.value = ""
							}}
						/>
					</label>
				</div>
				<p className="mt-3 text-sm">
					{value.externalIncome.length} external income rows · {value.payments.length} additional
					payment reviews · {state.remittances.length} registered remittances available.
				</p>
				{value.externalIncome.map(r => (
					<p key={r.key} className="text-sm">
						{r.key} · {r.stream} · {r.payee.registeredName || r.payee.lastName} · Income {r.base} ·
						Tax {r.tax}
					</p>
				))}
				{value.payments.map(r => (
					<p key={r.journalLineId} className="text-sm">
						Journal line {r.journalLineId} · {r.stream} Q{r.quarter} · {r.reference}
					</p>
				))}
				{value.debitExclusions.map(r => (
					<p key={r.journalLineId} className="text-sm">
						Excluded line {r.journalLineId}: {r.explanation} ({r.evidenceReference})
					</p>
				))}
				<details className="mt-3">
					<summary>Posted withholding liability debits to reconcile</summary>
					{state.lines
						.filter(l => Number(l.debit) > 0)
						.map(l => (
							<p key={str(l.id)} className="text-sm">
								Line {str(l.id)} · {str(l.reference)} · {str(l.date)} · {str(l.debit)}
							</p>
						))}
				</details>
			</details>
			<details open className="rounded border p-3">
				<summary className="cursor-pointer font-medium">
					Quarterly coverage and reconciliation
				</summary>
				<div className="mt-3 space-y-3">
					{value.quarters.map((q, index) => {
						const label = `${q.stream} Q${q.quarter}`
						const patch = (changes: Partial<typeof q>) =>
							update({
								...value,
								quarters: value.quarters.map((r, i) => (i === index ? { ...r, ...changes } : r)),
							})
						return (
							<details key={label} className="rounded border p-3">
								<summary className="cursor-pointer">
									{label} · {q.status} · Control tax {q.returnTax}
								</summary>
								<div className="mt-3 grid gap-3 sm:grid-cols-2">
									<label>
										Status
										<select
											aria-label={`${label} coverage`}
											className={inputClass}
											value={q.status}
											onChange={e => patch({ status: e.target.value as typeof q.status })}
										>
											{["complete", "nil", "not_applicable"].map(s => (
												<option key={s}>{s}</option>
											))}
										</select>
									</label>
									<Field
										label={`${label} control tax`}
										value={q.returnTax}
										change={v => patch({ returnTax: v })}
									/>
									<label>
										Saved quarterly return (optional)
										<select
											aria-label={`${label} source return`}
											className={inputClass}
											value={q.returnId ?? ""}
											onChange={e =>
												patch({ returnId: e.target.value ? Number(e.target.value) : undefined })
											}
										>
											<option value="">Use reviewed return/workpaper reference</option>
											{state.returns
												.filter(
													f =>
														f.formType === q.stream &&
														obj(f.formData).quarter === String(q.quarter) &&
														f.status !== "voided"
												)
												.map(f => (
													<option key={str(f.id)} value={str(f.id)}>
														{str(f.formNumber)} ({str(f.status)})
													</option>
												))}
										</select>
									</label>
									<Field
										label={`${label} return or workpaper reference`}
										value={q.returnReference}
										change={v => patch({ returnReference: v })}
									/>
									<Field
										label={`${label} completeness evidence`}
										value={q.evidenceReference}
										change={v => patch({ evidenceReference: v })}
									/>
									<Field
										label={`${label} difference explanation`}
										value={q.differenceExplanation}
										change={v => patch({ differenceExplanation: v })}
									/>
									<label className="flex items-start gap-2 text-sm">
										<input
											type="checkbox"
											aria-label={`${label} penalties reviewed`}
											checked={q.penaltiesConfirmed}
											onChange={e => patch({ penaltiesConfirmed: e.target.checked })}
										/>
										I reviewed payment penalties, including any verified zero amount.
									</label>
								</div>
							</details>
						)
					})}
				</div>
			</details>
			<Field
				label="Additional attachment sheets"
				value={String(value.additionalSheets)}
				change={v => update({ ...value, additionalSheets: Number(v) })}
			/>
			<label className="flex items-start gap-2 text-sm">
				<input
					type="checkbox"
					aria-label="Annual source completeness confirmed"
					checked={value.completenessConfirmed}
					onChange={e => onChange({ ...value, completenessConfirmed: e.target.checked })}
				/>
				All four quarters and all applicable income streams are complete. Nil and not-applicable
				decisions are supported by the evidence above.
			</label>
			<label className="flex items-start gap-2 text-sm">
				<input
					type="checkbox"
					aria-label="Annual remittance presentation confirmed"
					checked={value.remittancePresentationConfirmed}
					onChange={e => onChange({ ...value, remittancePresentationConfirmed: e.target.checked })}
				/>
				I reviewed the payment allocation. Multiple receipts will remain itemized in the payment
				attachment; the quarter row refers to that detail.
			</label>
		</div>
	)
}
