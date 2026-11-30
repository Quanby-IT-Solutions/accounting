"use client"

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Alert, AlertDescription, AlertTitle } from "@/core/components/ui/alert"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { orpc } from "@/services/orpc/client"
import { FinanceSummaryStrip } from "@/features/accounting-fmis/components/finance-summary-strip"
import { SourceDocumentToolbar } from "@/features/accounting-fmis/components/source-document-toolbar"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"

const money = new Intl.NumberFormat("en-PH", {
	style: "currency",
	currency: "PHP",
	minimumFractionDigits: 2,
	maximumFractionDigits: 2,
})

function currency(value: string | number | null | undefined) {
	const parsed = Number(value ?? 0)
	return money.format(Number.isFinite(parsed) ? parsed : 0)
}

function manilaToday() {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Manila",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(new Date())
}

function manilaYearStart() {
	return `${manilaToday().slice(0, 4)}-01-01`
}

function downloadPdf(fileName: string, contentBase64: string) {
	const bytes = Uint8Array.from(atob(contentBase64), character => character.charCodeAt(0))
	const blob = new Blob([bytes], { type: "application/pdf" })
	const url = URL.createObjectURL(blob)
	const link = document.createElement("a")
	link.href = url
	link.download = fileName
	link.click()
	URL.revokeObjectURL(url)
}

const LINES = [
	["Beginning SI no.", "beginningSiNo"],
	["Ending SI no.", "endingSiNo"],
	["Gross sales", "grossSales"],
	["VATable sales", "vatableSales"],
	["VAT", "outputVat"],
	["VAT-exempt sales", "vatExemptSales"],
	["Zero-rated sales", "zeroRatedSales"],
	["Senior Citizen discount (20% / 5% BNPC)", "seniorCitizenDiscount"],
	["PWD discount (20% / 5% BNPC)", "pwdDiscount"],
	["NAAC discount (20%)", "naacDiscount"],
	["Solo Parent discount (10%)", "soloParentDiscount"],
	["MOV discount (20%)", "movDiscount"],
	["Returns", "returns"],
	["Voids", "voids"],
	["Refunds", "refunds"],
	["Net sales", "netSales"],
	["Accumulated grand total", "accumulatedGrandTotal"],
] as const

export function SalesSummaryReadingPage({ kind }: { kind: "x" | "z" }) {
	const today = manilaToday()
	const [from, setFrom] = useState(kind === "x" ? manilaYearStart() : today)
	const [to, setTo] = useState(today)
	const [businessDate, setBusinessDate] = useState(today)
	const queryClient = useQueryClient()
	const period = kind === "z" ? { from: businessDate, to: businessDate } : { from, to }
	const summary = useQuery({
		...(kind === "x"
			? orpc.xReadings.summary.queryOptions({ input: period })
			: orpc.zReadings.summary.queryOptions({ input: { businessDate } })),
		enabled: kind === "z" ? Boolean(businessDate) : Boolean(from && to && from <= to),
		retry: false,
	})
	const generateX = useMutation(
		orpc.xReadings.generateSummary.mutationOptions({
			onSuccess: async () => {
				await queryClient.invalidateQueries({ queryKey: orpc.xReadings.key() })
				toast.success("X reading generated.")
			},
		})
	)
	const generateZ = useMutation(
		orpc.zReadings.generateSummary.mutationOptions({
			onSuccess: async () => {
				await queryClient.invalidateQueries({ queryKey: orpc.zReadings.key() })
				toast.success("Z reading generated.")
			},
		})
	)
	const generating = generateX.isPending || generateZ.isPending
	const title = kind === "x" ? "X Reading" : "Z Reading"
	const description =
		kind === "x"
			? "Interim sales summary from posted invoices. Generating an X reading does not reset the day."
			: "End-of-day sales summary from posted invoices for one business day."
	const report = summary.data
	const empty =
		report !== undefined &&
		report !== null &&
		report.transactionCount === 0 &&
		report.voids === "0.00" &&
		report.returns === "0.00" &&
		report.refunds === "0.00"

	async function exportPdf() {
		try {
			const file = await queryClient.fetchQuery(
				kind === "x"
					? orpc.xReadings.summaryPdf.queryOptions({ input: period })
					: orpc.zReadings.summaryPdf.queryOptions({ input: { businessDate } })
			)
			downloadPdf(file.fileName, file.contentBase64)
		} catch (error) {
			toast.error(getApiErrorMessage(error, "Unable to export the PDF."))
		}
	}

	const waiting = summary.isPending && !summary.isError && !summary.data

	return (
		<PsmsModulePage
			title={title}
			description={description}
			headerChildren={
				<div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:justify-end print:hidden">
					<Button
						type="button"
						size="sm"
						disabled={generating || (kind === "x" && from > to)}
						onClick={() => {
							const onError = (error: unknown) =>
								toast.error(getApiErrorMessage(error, "Unable to generate this reading."))
							if (kind === "x") generateX.mutate(period, { onError })
							else generateZ.mutate({ businessDate }, { onError })
						}}
					>
						{generating ? "Generating…" : `Generate ${title}`}
					</Button>
					<Button type="button" size="sm" variant="outline" onClick={() => window.print()}>
						Print
					</Button>
					<Button type="button" size="sm" variant="outline" disabled={!report} onClick={exportPdf}>
						PDF
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				{waiting ? <ModuleLoadingSkeleton /> : null}
				{summary.isError ? (
					<Alert variant="destructive">
						<AlertTitle>Unable to load this reading</AlertTitle>
						<AlertDescription>
							{getApiErrorMessage(summary.error, "Unable to load this reading.")}
						</AlertDescription>
					</Alert>
				) : null}
				{report ? (
					<FinanceSummaryStrip
						variant="cards"
						items={[
							{ label: "Gross sales", value: currency(report.grossSales) },
							{ label: "VAT", value: currency(report.outputVat) },
							{ label: "Net sales", value: currency(report.netSales) },
							{ label: "Accumulated grand total", value: currency(report.accumulatedGrandTotal) },
						]}
					/>
				) : null}
				<div className="print:hidden">
					<SourceDocumentToolbar
						id={`${kind}-reading-search`}
						search=""
						onSearchChange={() => undefined}
						placeholder="Posted invoices in this period"
						countLabel={
							report
								? `${report.transactionCount} posted invoices · ${report.companyName}`
								: undefined
						}
					>
						{kind === "z" ? (
							<div>
								<Label
									htmlFor="z-reading-date"
									className="text-muted-foreground text-xs font-medium"
								>
									Business date
								</Label>
								<Input
									id="z-reading-date"
									type="date"
									value={businessDate}
									onChange={event => setBusinessDate(event.target.value)}
									className="h-9"
								/>
							</div>
						) : (
							<>
								<div>
									<Label
										htmlFor="x-reading-from"
										className="text-muted-foreground text-xs font-medium"
									>
										Date From
									</Label>
									<Input
										id="x-reading-from"
										type="date"
										value={from}
										onChange={event => setFrom(event.target.value)}
										className="h-9"
									/>
								</div>
								<div>
									<Label
										htmlFor="x-reading-to"
										className="text-muted-foreground text-xs font-medium"
									>
										Date To
									</Label>
									<Input
										id="x-reading-to"
										type="date"
										value={to}
										onChange={event => setTo(event.target.value)}
										className="h-9"
									/>
								</div>
							</>
						)}
					</SourceDocumentToolbar>
				</div>
				{!waiting && empty ? (
					<Alert>
						<AlertTitle>No posted invoices for this period</AlertTitle>
						<AlertDescription>
							{kind === "z" &&
							report?.latestBusinessDate &&
							report.latestBusinessDate !== businessDate
								? `The latest posted sale is ${report.latestBusinessDate}.`
								: "Choose another period to review posted sales."}
							{kind === "z" &&
							report?.latestBusinessDate &&
							report.latestBusinessDate !== businessDate ? (
								<Button
									type="button"
									variant="link"
									className="px-2"
									onClick={() => setBusinessDate(report.latestBusinessDate!)}
								>
									Show that day
								</Button>
							) : null}
						</AlertDescription>
					</Alert>
				) : null}
				<div className="bg-background shadow-xs min-w-0 overflow-hidden rounded-lg border">
					<Table className="w-full text-sm">
						<TableHeader>
							<TableRow className="bg-muted/40 border-b">
								<TableHead className="text-muted-foreground px-4 py-3 text-xs font-semibold uppercase tracking-wide">
									{title}
									{report ? ` · ${report.periodStart} to ${report.periodEnd}` : ""}
								</TableHead>
								<TableHead className="text-muted-foreground px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide">
									Amount
								</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{report ? (
								LINES.map(([label, key]) => {
									const value = report[key]
									const numeric = key !== "beginningSiNo" && key !== "endingSiNo"
									return (
										<TableRow key={key}>
											<TableCell className="px-4 py-3">{label}</TableCell>
											<TableCell className="px-4 py-3 text-right tabular-nums">
												{numeric ? currency(value) : value || "—"}
											</TableCell>
										</TableRow>
									)
								})
							) : (
								<TableRow>
									<TableCell colSpan={2} className="text-muted-foreground h-24 text-center">
										{waiting
											? "Loading this reading…"
											: summary.isError
												? "This reading could not be loaded."
												: "No source documents match the current filters."}
									</TableCell>
								</TableRow>
							)}
						</TableBody>
					</Table>
				</div>
			</div>
		</PsmsModulePage>
	)
}
