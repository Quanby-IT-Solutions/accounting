"use client"

import { Button } from "@/core/components/ui/button"
import { Checkbox } from "@/core/components/ui/checkbox"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"

import type { Bir2307BookLine, Bir2307Direction, Bir2307Source } from "../api/use-bir-2307"
import {
	blankBookAllocation,
	bookFactsSignature,
	bookLineMatchesSource,
	type BookAllocationDraft,
} from "../lib/book-allocations"

export function BookAllocationReview({
	drafts,
	onChange,
	sources,
	lines,
	direction,
	disabled = false,
	readOnly = false,
}: {
	drafts: BookAllocationDraft[]
	onChange: (rows: BookAllocationDraft[]) => void
	sources: Bir2307Source[]
	lines: Bir2307BookLine[]
	direction: Bir2307Direction
	disabled?: boolean
	readOnly?: boolean
}) {
	function update(index: number, changes: Partial<BookAllocationDraft>) {
		if (disabled || readOnly) return
		onChange(
			drafts.map((row, at) =>
				at === index
					? {
							...row,
							...changes,
							...(Object.hasOwn(changes, "confirmed")
								? {
										reviewedLineSignature:
											changes.confirmed && lines.find(line => line.id === row.journalLineId)
												? bookFactsSignature(lines.find(line => line.id === row.journalLineId)!)
												: undefined,
									}
								: { confirmed: false, reviewedLineSignature: undefined }),
						}
					: row
			)
		)
	}
	return (
		<section aria-label="Reviewed book allocations" className="space-y-3 rounded-lg border p-3">
			<h3 className="text-sm font-semibold">
				{readOnly ? "Saved book provenance" : "Review actual withholding postings"}
			</h3>
			<p className="text-muted-foreground text-xs">
				Select the actual creditable withholding posting and verify its ATC and tax base. Cash,
				invoice VAT, final income withholding and an invoice total are not substituted. Each whole
				journal line can be used once.
			</p>
			{drafts.map((row, index) => {
				const source = sources.find(value => value.id === row.sourceId)
				const line = lines.find(value => value.id === row.journalLineId)
				return (
					<fieldset
						key={index}
						disabled={disabled || readOnly}
						className="space-y-3 rounded-lg border p-3"
					>
						<legend className="px-1 text-xs font-semibold">Allocation {index + 1}</legend>
						<div className="grid gap-3 sm:grid-cols-2">
							<div className="space-y-1">
								<Label htmlFor={`cwt-book-source-${index}`}>Source invoice</Label>
								<select
									id={`cwt-book-source-${index}`}
									value={row.sourceId || ""}
									className="border-input bg-background h-9 w-full rounded-md border px-2 text-sm"
									onChange={event => update(index, { sourceId: Number(event.target.value) })}
								>
									<option value="">Choose selected invoice</option>
									{!source && row.sourceId ? (
										<option value={row.sourceId}>Invoice ID {row.sourceId} — unavailable</option>
									) : null}
									{sources.map(value => (
										<option key={value.id} value={value.id}>
											{value.reference} — {value.partyName}
										</option>
									))}
								</select>
							</div>
							<div className="space-y-1">
								<Label htmlFor={`cwt-book-line-${index}`}>Actual posted withholding line</Label>
								<select
									id={`cwt-book-line-${index}`}
									value={row.journalLineId || ""}
									className="border-input bg-background h-9 w-full rounded-md border px-2 text-sm"
									onChange={event => {
										const selected = lines.find(value => value.id === Number(event.target.value))
										update(index, {
											journalLineId: selected?.id ?? 0,
											recognitionDate: selected?.date ?? "",
										})
									}}
								>
									<option value="">Choose verified book line</option>
									{!line && row.journalLineId ? (
										<option value={row.journalLineId}>
											Journal line {row.journalLineId} — unavailable
										</option>
									) : null}
									{lines.map(value => (
										<option
											key={value.id}
											value={value.id}
											disabled={!source || !bookLineMatchesSource(value, source, direction)}
										>
											{value.reference} · {value.accountCode} {value.accountName} · PHP{" "}
											{direction === "sales" ? value.debitAmount : value.creditAmount}
										</option>
									))}
								</select>
							</div>
							<div className="space-y-1">
								<Label htmlFor={`cwt-book-section-${index}`}>Certificate section</Label>
								<select
									id={`cwt-book-section-${index}`}
									value={row.section}
									className="border-input bg-background h-9 w-full rounded-md border px-2 text-sm"
									onChange={event =>
										update(index, { section: event.target.value as "income" | "business" })
									}
								>
									<option value="income">Expanded withholding on income</option>
									<option value="business">Withholding of business tax</option>
								</select>
							</div>
							<div className="space-y-1">
								<Label htmlFor={`cwt-book-atc-${index}`}>Verified ATC</Label>
								<Input
									id={`cwt-book-atc-${index}`}
									value={row.atc}
									maxLength={5}
									onChange={event => update(index, { atc: event.target.value.toUpperCase() })}
								/>
							</div>
							<div className="space-y-1">
								<Label htmlFor={`cwt-book-nature-${index}`}>Nature of income payment</Label>
								<Input
									id={`cwt-book-nature-${index}`}
									value={row.incomePayment}
									maxLength={100}
									onChange={event => update(index, { incomePayment: event.target.value })}
								/>
							</div>
							<div className="space-y-1">
								<Label htmlFor={`cwt-book-base-${index}`}>Reviewed withholding base</Label>
								<Input
									id={`cwt-book-base-${index}`}
									inputMode="decimal"
									value={row.taxBase}
									onChange={event => update(index, { taxBase: event.target.value })}
									placeholder="Actual base, excluding unrelated amounts"
								/>
								{source ? (
									<div className="space-y-1">
										<p className="text-muted-foreground text-xs">
											Recorded income before VAT: PHP {source.incomeAmount}. Review the portion
											actually subject to this withholding; mixed payments may need a smaller base.
										</p>
										<Button
											type="button"
											variant="outline"
											size="sm"
											disabled={disabled || readOnly}
											onClick={() => update(index, { taxBase: source.incomeAmount })}
										>
											Use recorded pre-VAT base
										</Button>
									</div>
								) : null}
							</div>
						</div>
						{line ? (
							<p className="bg-muted/30 rounded-md p-2 text-xs">
								Posted {line.date} · Entry {line.entryId}, line {line.id} · {line.reference} ·{" "}
								{line.accountCode} {line.accountName} · Actual tax-side amount PHP{" "}
								{direction === "sales" ? line.debitAmount : line.creditAmount}
								{line.partyName
									? ` · ${line.partyName}`
									: " · No party on posting: verify matching support"}
								. Recognition date: {row.recognitionDate || "not selected"}.
							</p>
						) : (
							<p className="text-muted-foreground text-xs">
								No eligible tax posting selected. Post the actual withholding entry in{" "}
								<a href="/accounting/general-journal" className="text-primary underline">
									General Journal
								</a>{" "}
								before generating; no zero or estimated amount will be used.
							</p>
						)}
						<label className="flex items-start gap-2 text-xs">
							<Checkbox
								checked={row.confirmed}
								aria-label={`Confirm book allocation ${index + 1}`}
								onCheckedChange={value => update(index, { confirmed: value === true })}
							/>
							<span>
								I verified this exact posting is creditable withholding for the selected invoice,
								with the stated ATC, base and recognition date.
							</span>
						</label>
						{!readOnly ? (
							<Button
								type="button"
								variant="ghost"
								size="sm"
								disabled={disabled}
								onClick={() => {
									if (!disabled) onChange(drafts.filter((_, at) => at !== index))
								}}
							>
								Remove allocation {index + 1}
							</Button>
						) : null}
					</fieldset>
				)
			})}
			{!readOnly ? (
				<Button
					type="button"
					variant="outline"
					size="sm"
					disabled={disabled || !sources.length || drafts.length >= 100}
					onClick={() => {
						if (!disabled) onChange([...drafts, blankBookAllocation(sources[0]?.id)])
					}}
				>
					Add book allocation
				</Button>
			) : null}
		</section>
	)
}
