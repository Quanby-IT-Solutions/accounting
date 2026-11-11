"use client"

import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"

import type { Bir2307AutofillGroup, Bir2307Direction } from "../api/use-bir-2307"
import { bir2307MonthlyLabels } from "../lib/certificate-period"

type Props = {
	direction: Bir2307Direction
	year: string
	quarter: number
	onYearChange: (year: string) => void
	onQuarterChange: (quarter: number) => void
	validPeriod: boolean
	groups: Bir2307AutofillGroup[]
	warnings: string[]
	loading: boolean
	refreshing: boolean
	busy: boolean
	error: string | null
	notice: string | null
	onReload: () => void
	onPrepare: () => void
	onOpenExisting: (id: number) => void
	onPreview: (group: Bir2307AutofillGroup) => void
}

function taxTotal(group: Bir2307AutofillGroup) {
	if (!group.ready) return "Needs source facts"
	const data = group.prefill.formData
	const rows = [
		...(Array.isArray(data.incomeRows) ? data.incomeRows : []),
		...(Array.isArray(data.businessRows) ? data.businessRows : []),
	]
	const total = rows.reduce((sum, row) => sum + Number(row.taxWithheld || 0), 0)
	return Number.isFinite(total)
		? new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(total)
		: "Needs review"
}

export function AutomaticPreparation(props: Props) {
	const ready = props.groups.filter(group => group.ready)
	const months = bir2307MonthlyLabels(props.quarter)
	return (
		<section
			aria-labelledby="cwt-automatic-title"
			className="space-y-4 rounded-xl border p-4 sm:p-5"
		>
			<div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
				<div className="max-w-2xl space-y-1">
					<h2 id="cwt-automatic-title" className="font-semibold">
						Prepare from saved transactions
					</h2>
					<p className="text-muted-foreground text-sm leading-relaxed">
						Saved {props.direction === "sales" ? "customer" : "supplier"} transactions are grouped
						automatically by counterparty and quarter, with recorded ATCs, monthly tax bases and
						actual withholding. Prepare all ready drafts, then open each certificate to review it.
					</p>
				</div>
				<Button
					type="button"
					onClick={props.onPrepare}
					disabled={
						props.busy || props.loading || props.refreshing || !props.validPeriod || !ready.length
					}
					className="w-full shrink-0 sm:w-auto"
				>
					{props.busy ? "Preparing drafts…" : `Prepare all ready drafts (${ready.length})`}
				</Button>
			</div>
			<div className="grid gap-3 sm:grid-cols-[minmax(0,10rem)_minmax(0,10rem)_auto] sm:items-end">
				<div className="space-y-1.5">
					<Label htmlFor="cwt-auto-year">Year</Label>
					<Input
						id="cwt-auto-year"
						value={props.year}
						inputMode="numeric"
						maxLength={4}
						disabled={props.busy}
						onChange={event => props.onYearChange(event.target.value)}
					/>
				</div>
				<div className="space-y-1.5">
					<Label htmlFor="cwt-auto-quarter">Quarter</Label>
					<select
						id="cwt-auto-quarter"
						value={props.quarter}
						disabled={props.busy}
						className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
						onChange={event => props.onQuarterChange(Number(event.target.value))}
					>
						{[1, 2, 3, 4].map(quarter => (
							<option key={quarter} value={quarter}>
								Q{quarter}
							</option>
						))}
					</select>
				</div>
				<Button
					type="button"
					variant="outline"
					className="w-full sm:w-fit"
					disabled={props.busy || props.refreshing || !props.validPeriod}
					onClick={props.onReload}
				>
					{props.refreshing ? "Checking saved transactions…" : "Refresh saved transactions"}
				</Button>
			</div>
			{!props.validPeriod ? (
				<p role="alert" className="text-destructive text-sm">
					Enter a four-digit year between 1900 and 9999.
				</p>
			) : null}
			{props.error ? (
				<p role="alert" className="text-destructive rounded-lg border p-3 text-sm">
					{props.error}
				</p>
			) : null}
			{props.notice ? (
				<p role="status" className="rounded-lg border p-3 text-sm">
					{props.notice}
				</p>
			) : null}
			{props.loading ? (
				<p role="status" className="text-muted-foreground text-sm">
					Checking saved withholding facts…
				</p>
			) : null}
			{props.validPeriod && !props.loading && !props.error && !props.groups.length ? (
				<p className="text-muted-foreground bg-muted/30 rounded-lg p-3 text-sm">
					No certificate groups are ready from saved transactions for this quarter. Withholding
					amounts, ATCs and tax bases must be recorded on the source transactions; invoice totals
					and VAT are not used as substitutes.
				</p>
			) : null}
			<div className="grid min-w-0 gap-3 lg:grid-cols-2">
				{props.groups.map(group => (
					<article key={group.key} className="min-w-0 space-y-3 rounded-lg border p-4">
						<div className="flex flex-wrap items-start justify-between gap-2">
							<div className="min-w-0 space-y-1">
								<h3 className="font-medium [overflow-wrap:anywhere]">
									{group.partyName || "Counterparty details missing"}
								</h3>
								<p className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
									TIN {group.partyTin || "not recorded"}
								</p>
							</div>
							<Badge variant="outline">
								{group.ready
									? "Ready to prepare"
									: group.existingCertificateIds.length && !group.prefill.sourceIds.length
										? "Existing certificate"
										: "Missing source facts"}
							</Badge>
						</div>
						<p className="text-sm tabular-nums">
							{group.prefill.sourceIds.length} source{" "}
							{group.prefill.sourceIds.length === 1 ? "transaction" : "transactions"} · Tax withheld{" "}
							{taxTotal(group)}
						</p>
						{!group.ready && Number(group.recordedWithholdingAmount) > 0 ? (
							<p className="text-muted-foreground text-xs tabular-nums">
								Recorded invoice withholding: {group.recordedWithholdingAmount} — not reconciled to
								actual withholding postings.
							</p>
						) : null}
						{group.prefill.sourceSnapshots.length ? (
							<p className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
								{group.prefill.sourceSnapshots.map(source => source.reference).join(", ")}
							</p>
						) : null}
						{[
							...(Array.isArray(group.prefill.formData.incomeRows)
								? group.prefill.formData.incomeRows
								: []),
							...(Array.isArray(group.prefill.formData.businessRows)
								? group.prefill.formData.businessRows
								: []),
						]
							.filter(
								row =>
									row.atc ||
									row.incomePayment ||
									row.firstMonth ||
									row.secondMonth ||
									row.thirdMonth
							)
							.map((row, index) => (
								<div key={index} className="bg-muted/30 space-y-1 rounded-md p-3 text-xs">
									<p className="font-medium [overflow-wrap:anywhere]">
										{String(row.incomePayment || "Income payment")} · ATC{" "}
										{String(row.atc || "not recorded")}
									</p>
									<p className="text-muted-foreground [overflow-wrap:anywhere]">
										Recorded tax bases:{" "}
										{(["firstMonth", "secondMonth", "thirdMonth"] as const)
											.map(
												(field, month) =>
													`${months[month]} ${typeof row[field] === "string" && row[field].trim() ? row[field] : "not recorded"}`
											)
											.join(" · ")}
									</p>
								</div>
							))}
						{group.missingFacts.length ? (
							<ul className="space-y-1 text-sm">
								{group.missingFacts.map((fact, index) => (
									<li key={`${index}:${fact}`} className="[overflow-wrap:anywhere]">
										{fact}
									</li>
								))}
							</ul>
						) : null}
						<Button
							type="button"
							variant="outline"
							size="sm"
							disabled={props.busy}
							onClick={() => props.onPreview(group)}
						>
							Review filled form
						</Button>
						{group.existingCertificateIds.map(id => (
							<Button
								key={id}
								type="button"
								variant="outline"
								size="sm"
								disabled={props.busy}
								onClick={() => props.onOpenExisting(id)}
							>
								Open existing certificate {id}
							</Button>
						))}
					</article>
				))}
			</div>
			{props.warnings.map((warning, index) => (
				<p
					key={`${index}:${warning}`}
					className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs"
				>
					{warning}
				</p>
			))}
			<p className="text-muted-foreground text-xs">
				Preparation saves drafts only. It does not confirm, sign, receive, issue or furnish a
				certificate.
			</p>
		</section>
	)
}
