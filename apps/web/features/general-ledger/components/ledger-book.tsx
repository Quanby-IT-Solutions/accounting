"use client"

import type { GlLedgerBookSection } from "@/features/general-ledger/api/use-general-ledger"

function money(value: string) {
	const amount = Number(value)
	const safe = Number.isFinite(amount) ? amount : 0
	return `PHP ${safe.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function ledgerBookCsv(sections: GlLedgerBookSection[]) {
	const rows = ["Account Code,Account Name,Side,Date,Particular,Ref,Amount"]
	const cell = (value: string) =>
		/[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
	for (const section of sections) {
		for (const line of [
			...section.debitLines.map(item => ["Debit", item] as const),
			...section.creditLines.map(item => ["Credit", item] as const),
		])
			rows.push(
				[
					section.accountCode,
					section.accountName,
					line[0],
					line[1].dateLabel,
					line[1].particular,
					line[1].ref,
					line[1].amount,
				]
					.map(cell)
					.join(",")
			)
		rows.push(
			[
				section.accountCode,
				section.accountName,
				section.endingSide,
				section.endingDateLabel,
				"Ending Balance",
				"",
				section.endingBalance,
			]
				.map(cell)
				.join(",")
		)
	}
	return rows.join("\n")
}

function Side({
	label,
	lines,
	total,
}: {
	label: string
	lines: GlLedgerBookSection["debitLines"]
	total: string
}) {
	return (
		<div className="min-w-0">
			<div className="text-muted-foreground grid grid-cols-[4.5rem_minmax(0,1fr)_3rem_minmax(6.5rem,auto)] gap-2 whitespace-nowrap border-b px-2 py-2 text-xs font-semibold uppercase tracking-wide">
				<span>Date</span>
				<span>{label}</span>
				<span>Ref</span>
				<span className="text-right">Amount</span>
			</div>
			{lines.length === 0 ? (
				<p className="text-muted-foreground px-2 py-3 text-sm">No {label.toLowerCase()} entries.</p>
			) : (
				lines.map(line => (
					<div
						key={`${line.date}-${line.ref}-${line.particular}-${line.amount}`}
						className="grid grid-cols-[4.5rem_minmax(0,1fr)_3rem_minmax(6.5rem,auto)] gap-2 px-2 py-1.5 text-sm"
					>
						<span className="whitespace-nowrap tabular-nums">{line.dateLabel}</span>
						<span className="wrap-anywhere">{line.particular}</span>
						<span className="whitespace-nowrap">{line.ref}</span>
						<span className="whitespace-nowrap text-right tabular-nums">{money(line.amount)}</span>
					</div>
				))
			)}
			<div className="grid grid-cols-[4.5rem_minmax(0,1fr)_3rem_minmax(6.5rem,auto)] gap-2 border-t px-2 py-2 text-sm font-semibold">
				<span className="col-span-3">Total</span>
				<span className="whitespace-nowrap text-right tabular-nums">{money(total)}</span>
			</div>
		</div>
	)
}

export function LedgerBook({
	year,
	sections,
	loading,
	error,
	onRetry,
	onOpenDetail,
}: {
	year: number
	sections: GlLedgerBookSection[]
	loading: boolean
	error: boolean
	onRetry: () => void
	onOpenDetail: (accountCode: string) => void
}) {
	if (loading)
		return (
			<p role="status" className="text-muted-foreground py-12 text-center text-sm">
				Loading the general ledger…
			</p>
		)
	if (error)
		return (
			<div className="py-12 text-center">
				<p role="alert" className="text-destructive text-sm">
					The general ledger could not be loaded.
				</p>
				<button type="button" className="mt-2 text-sm underline" onClick={onRetry}>
					Retry
				</button>
			</div>
		)
	if (sections.length === 0)
		return (
			<p className="text-muted-foreground py-12 text-center text-sm">
				No accounts have a balance or posted activity for {year}.
			</p>
		)
	return (
		<div className="space-y-8">
			{sections.map(section => (
				<section
					key={section.accountCode}
					className="bg-card break-after-page rounded-lg border p-4"
				>
					<header className="mb-3 flex items-baseline justify-between gap-4 border-b pb-2">
						<h2 className="text-foreground wrap-anywhere text-base font-semibold">
							{section.accountName}
						</h2>
						<p className="whitespace-nowrap font-semibold tabular-nums">{section.accountCode}</p>
					</header>
					<p className="text-muted-foreground mb-2 text-xs font-semibold">{year}</p>
					<div className="grid gap-4 lg:grid-cols-2">
						<Side label="Debit" lines={section.debitLines} total={section.debitTotal} />
						<Side label="Credit" lines={section.creditLines} total={section.creditTotal} />
					</div>
					<p className="mt-3 text-sm font-semibold">
						{section.endingDateLabel} Ending Balance{" "}
						<span className="whitespace-nowrap tabular-nums">{money(section.endingBalance)}</span>
						<span className="text-muted-foreground ml-2 text-xs font-medium uppercase">
							{section.endingSide}
						</span>
					</p>
					<button
						type="button"
						className="text-muted-foreground mt-2 text-xs underline"
						onClick={() => onOpenDetail(section.accountCode)}
					>
						View transactions for {section.accountCode}
					</button>
				</section>
			))}
		</div>
	)
}
