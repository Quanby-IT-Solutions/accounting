"use client"

import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import type { GlLedgerBookSection } from "@/features/general-ledger/api/use-general-ledger"

function money(value: string) {
	const amount = Number(value)
	const safe = Number.isFinite(amount) ? amount : 0
	return `PHP ${safe.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function ledgerBookCsv(sections: GlLedgerBookSection[]) {
	const rows = [
		"Account Code,Account Name,Debit Date,Debit Particular,Debit Ref,Debit,Credit Date,Credit Particular,Credit Ref,Credit",
	]
	const cell = (value: string) =>
		/[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
	for (const section of sections) {
		const count = Math.max(section.debitLines.length, section.creditLines.length, 1)
		for (let index = 0; index < count; index += 1) {
			const debit = section.debitLines[index]
			const credit = section.creditLines[index]
			rows.push(
				[
					section.accountCode,
					section.accountName,
					debit?.dateLabel ?? "",
					debit?.particular ?? "",
					debit?.ref ?? "",
					debit?.amount ?? "",
					credit?.dateLabel ?? "",
					credit?.particular ?? "",
					credit?.ref ?? "",
					credit?.amount ?? "",
				]
					.map(cell)
					.join(",")
			)
		}
		rows.push(
			[
				section.accountCode,
				section.accountName,
				"",
				"Debit total",
				"",
				section.debitTotal,
				"",
				"Credit total",
				"",
				section.creditTotal,
			]
				.map(cell)
				.join(",")
		)
		rows.push(
			[
				section.accountCode,
				section.accountName,
				section.endingSide === "debit" ? section.endingDateLabel : "",
				section.endingSide === "debit" ? "Ending Balance" : "",
				"",
				section.endingSide === "debit" ? section.endingBalance : "",
				section.endingSide === "credit" ? section.endingDateLabel : "",
				section.endingSide === "credit" ? "Ending Balance" : "",
				"",
				section.endingSide === "credit" ? section.endingBalance : "",
			]
				.map(cell)
				.join(",")
		)
	}
	return rows.join("\n")
}

const headClass =
	"h-10 px-4 text-xs font-semibold tracking-wide whitespace-nowrap text-slate-500 uppercase dark:text-slate-400"
const amountClass = "min-w-32 whitespace-nowrap px-4 text-right tabular-nums"

export function LedgerBook({
	year,
	sections,
	loading,
	error,
	onRetry,
}: {
	year: number
	sections: GlLedgerBookSection[]
	loading: boolean
	error: boolean
	onRetry: () => void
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
					Retry ledger book
				</button>
			</div>
		)
	if (sections.length === 0)
		return (
			<p className="text-muted-foreground py-12 text-center text-sm">
				No accounts match this search, account, or period.
			</p>
		)
	return (
		<div className="bg-background shadow-xs min-w-0 overflow-hidden rounded-lg border">
			<div className="overflow-x-auto">
				<Table className="min-w-[1120px] text-xs" containerClassName="border-0 shadow-none">
					<TableHeader className="dark:bg-muted/35 bg-gray-50 [&_th]:px-4 [&_th]:py-3 [&_th]:text-xs [&_th]:font-semibold [&_th]:uppercase [&_th]:tracking-wide [&_th]:text-slate-500 dark:[&_th]:text-slate-400">
						<TableRow className="hover:bg-transparent">
							<TableHead className={headClass}>Date</TableHead>
							<TableHead className={`${headClass} min-w-40`}>Particular</TableHead>
							<TableHead className={headClass}>Ref</TableHead>
							<TableHead className={`${headClass} text-right`}>Debit</TableHead>
							<TableHead className={headClass}>Date</TableHead>
							<TableHead className={`${headClass} min-w-40`}>Particular</TableHead>
							<TableHead className={headClass}>Ref</TableHead>
							<TableHead className={`${headClass} text-right`}>Credit</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{sections.map(section => {
							const count = Math.max(section.debitLines.length, section.creditLines.length, 1)
							return [
								<TableRow key={`${section.accountCode}-account`} className="bg-muted/50">
									<TableCell colSpan={8} className="font-semibold">
										<span className="flex items-baseline justify-between gap-4">
											<span className="wrap-anywhere">{section.accountName}</span>
											<span className="whitespace-nowrap tabular-nums">{section.accountCode}</span>
										</span>
									</TableCell>
								</TableRow>,
								<TableRow key={`${section.accountCode}-year`}>
									<TableCell className="text-muted-foreground text-xs font-semibold">
										{year}
									</TableCell>
									<TableCell colSpan={3} />
									<TableCell className="text-muted-foreground text-xs font-semibold">
										{year}
									</TableCell>
									<TableCell colSpan={3} />
								</TableRow>,
								...Array.from({ length: count }, (_, index) => {
									const debit = section.debitLines[index]
									const credit = section.creditLines[index]
									return (
										<TableRow key={`${section.accountCode}-line-${index}`}>
											<TableCell className="whitespace-nowrap tabular-nums">
												{debit?.dateLabel ?? ""}
											</TableCell>
											<TableCell className="wrap-anywhere whitespace-normal">
												{debit?.particular ?? ""}
											</TableCell>
											<TableCell className="whitespace-nowrap">{debit?.ref ?? ""}</TableCell>
											<TableCell className={amountClass}>
												{debit ? money(debit.amount) : ""}
											</TableCell>
											<TableCell className="whitespace-nowrap tabular-nums">
												{credit?.dateLabel ?? ""}
											</TableCell>
											<TableCell className="wrap-anywhere whitespace-normal">
												{credit?.particular ?? ""}
											</TableCell>
											<TableCell className="whitespace-nowrap">{credit?.ref ?? ""}</TableCell>
											<TableCell className={amountClass}>
												{credit ? money(credit.amount) : ""}
											</TableCell>
										</TableRow>
									)
								}),
								<TableRow key={`${section.accountCode}-total`} className="font-semibold">
									<TableCell colSpan={3}>Total</TableCell>
									<TableCell className={amountClass}>{money(section.debitTotal)}</TableCell>
									<TableCell colSpan={3}>Total</TableCell>
									<TableCell className={amountClass}>{money(section.creditTotal)}</TableCell>
								</TableRow>,
								<TableRow key={`${section.accountCode}-ending`} className="font-semibold">
									<TableCell colSpan={3}>
										{section.endingSide === "debit"
											? `${section.endingDateLabel} Ending Balance`
											: ""}
									</TableCell>
									<TableCell className={amountClass}>
										{section.endingSide === "debit" ? money(section.endingBalance) : ""}
									</TableCell>
									<TableCell colSpan={3}>
										{section.endingSide === "credit"
											? `${section.endingDateLabel} Ending Balance`
											: ""}
									</TableCell>
									<TableCell className={amountClass}>
										{section.endingSide === "credit" ? money(section.endingBalance) : ""}
									</TableCell>
								</TableRow>,
							]
						})}
					</TableBody>
				</Table>
			</div>
		</div>
	)
}
