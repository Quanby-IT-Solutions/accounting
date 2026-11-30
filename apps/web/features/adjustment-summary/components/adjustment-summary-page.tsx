"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { getApiErrorMessage } from "@/core/lib/api-error"
import {
	ACCOUNTING_MODULES,
	getAccountingCategorySlug,
} from "@/features/accounting-fmis/accounting-modules"
import { authClient } from "@/services/better-auth/auth-client"
import { orpc } from "@/services/orpc/client"

const moduleSlug = "adjustment-summary"
const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === moduleSlug)!

const TYPES = [
	["all", "All adjustment types"],
	["void", "Void"],
	["sales_return", "Sales return / credit memo"],
	["debit_memo", "Debit memo"],
	["refund", "Refund"],
	["offline_sync", "Offline sync adjustment"],
] as const

function manilaToday() {
	const parts = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Manila",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(new Date())
	const value = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)?.value ?? ""
	return `${value("year")}-${value("month")}-${value("day")}`
}

function monthStartIso() {
	return `${manilaToday().slice(0, 8)}01`
}

export function AdjustmentSummaryPage() {
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const [from, setFrom] = useState(monthStartIso)
	const [to, setTo] = useState(manilaToday)
	const [adjustmentType, setAdjustmentType] = useState<(typeof TYPES)[number][0]>("all")
	const [branchId, setBranchId] = useState<number | null>(null)
	const [exportError, setExportError] = useState<string | null>(null)
	const queryClient = useQueryClient()
	const filters = {
		from,
		to,
		adjustmentType,
		branchId,
	}
	const summary = useQuery({
		...orpc.adjustmentSummary.get.queryOptions({ input: filters }),
		enabled: Boolean(session?.user) && from <= to,
		staleTime: 0,
		networkMode: "always",
		refetchOnMount: "always",
	})

	if (isPending) return null
	if (!canAccessAnyCapability(currentRole, [accountingModule.accessCapability])) {
		return (
			<PsmsModulePage
				title={accountingModule.title}
				description={accountingModule.description}
				breadcrumbs={[{ label: "Accounting", href: "/accounting" }]}
			>
				<p className="text-muted-foreground text-sm">
					Your role cannot open the summary of adjustments.
				</p>
			</PsmsModulePage>
		)
	}

	async function download(format: "csv" | "pdf") {
		setExportError(null)
		try {
			const fresh = await summary.refetch()
			if (!fresh.data) throw new Error("Load the summary before exporting.")
			const file = await queryClient.fetchQuery({
				...orpc.adjustmentSummary.export.queryOptions({
					input: { ...filters, format },
				}),
				staleTime: 0,
			})
			const bytes =
				format === "pdf"
					? Uint8Array.from(atob(file.body), character => character.charCodeAt(0))
					: new TextEncoder().encode(file.body)
			const blob = new Blob([bytes], { type: file.contentType })
			const url = URL.createObjectURL(blob)
			const anchor = document.createElement("a")
			anchor.href = url
			anchor.download = file.filename
			anchor.click()
			URL.revokeObjectURL(url)
		} catch (error) {
			setExportError(getApiErrorMessage(error, "The export could not be prepared."))
		}
	}

	const rows = summary.data?.rows ?? []
	const totals = summary.data?.totals
	const branches = summary.data?.branches ?? []

	return (
		<PsmsModulePage
			title={accountingModule.title}
			description={accountingModule.description}
			breadcrumbs={[
				{
					label: accountingModule.category,
					href: `/accounting?category=${getAccountingCategorySlug(accountingModule.category)}`,
				},
				{ label: accountingModule.shortTitle },
			]}
		>
			<div className="bg-card space-y-4 rounded-lg border p-4">
				<div className="grid gap-3 md:grid-cols-4">
					<div className="space-y-1.5">
						<Label htmlFor="adjustment-summary-from">From</Label>
						<Input
							id="adjustment-summary-from"
							type="date"
							value={from}
							onChange={event => setFrom(event.target.value)}
						/>
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="adjustment-summary-to">To</Label>
						<Input
							id="adjustment-summary-to"
							type="date"
							value={to}
							onChange={event => setTo(event.target.value)}
						/>
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="adjustment-summary-type">Adjustment type</Label>
						<select
							id="adjustment-summary-type"
							className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
							value={adjustmentType}
							onChange={event =>
								setAdjustmentType(event.target.value as (typeof TYPES)[number][0])
							}
						>
							{TYPES.map(([value, label]) => (
								<option key={value} value={value}>
									{label}
								</option>
							))}
						</select>
					</div>
					{branches.length > 0 ? (
						<div className="space-y-1.5">
							<Label htmlFor="adjustment-summary-branch">Branch</Label>
							<select
								id="adjustment-summary-branch"
								className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
								value={branchId ?? ""}
								onChange={event =>
									setBranchId(event.target.value ? Number(event.target.value) : null)
								}
							>
								<option value="">All branches</option>
								{branches.map(branch => (
									<option key={branch.id} value={branch.id}>
										{branch.code} · {branch.name}
									</option>
								))}
							</select>
						</div>
					) : null}
				</div>
				<div className="flex flex-wrap gap-2">
					<Button type="button" variant="outline" onClick={() => void download("csv")}>
						Export CSV
					</Button>
					<Button type="button" onClick={() => void download("pdf")}>
						Export PDF
					</Button>
				</div>
				{from > to ? (
					<p role="alert" className="text-destructive text-sm">
						The start date cannot be after the end date.
					</p>
				) : null}
				{exportError ? (
					<p role="alert" className="text-destructive text-sm">
						{exportError}
					</p>
				) : null}
				{summary.data ? (
					<p className="text-muted-foreground text-xs">
						{summary.data.header.taxpayerName} · TIN {summary.data.header.tin} ·{" "}
						{summary.data.header.address} · Period {summary.data.header.period} · Generated{" "}
						{summary.data.header.generatedAt} · {summary.data.header.user}
					</p>
				) : null}
				{summary.isLoading ? (
					<p role="status" className="text-muted-foreground text-sm">
						Loading the summary of adjustments…
					</p>
				) : null}
				{summary.isError ? (
					<p role="alert" className="text-destructive text-sm">
						{getApiErrorMessage(summary.error, "The summary of adjustments could not be loaded.")}
					</p>
				) : null}
				{summary.isSuccess && rows.length === 0 ? (
					<p className="text-muted-foreground text-sm">No adjustments were issued in this period.</p>
				) : null}
				{summary.isSuccess && rows.length > 0 ? (
					<p className="text-sm">
						{rows.length} adjustment document{rows.length === 1 ? "" : "s"} for {summary.data?.header.period}
					</p>
				) : null}
				{summary.isSuccess ? (
					<RecordTableViewport label="Summary of adjustments" sizing="natural">
						<table className="w-max min-w-full text-sm wrap-normal whitespace-nowrap">
							<thead>
								<tr className="bg-muted/60 border-b text-left">
									{[
										"Adjustment SN",
										"Date",
										"Type",
										"Reference Invoice No.",
										"Invoice date",
										"Customer",
										"TIN",
										"Reason",
										"VATable",
										"VAT",
										"Exempt",
										"Zero-rated",
										"Total amount",
										"Reversal JE",
										"Prepared by",
									].map(heading => (
										<th key={heading} className="px-2 py-2 font-semibold">
											{heading}
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								{rows.map(row => (
									<tr key={`${row.adjustmentSn}-${row.referenceInvoiceNo}`} className="border-b">
										<td className="px-2 py-2 font-semibold">{row.adjustmentSn}</td>
										<td className="px-2 py-2">{row.date}</td>
										<td className="px-2 py-2">{row.type}</td>
										<td className="px-2 py-2 font-semibold">
											Reference Invoice No. {row.referenceInvoiceNo}
										</td>
										<td className="px-2 py-2">{row.invoiceDate}</td>
										<td className="px-2 py-2">{row.customer}</td>
										<td className="px-2 py-2">{row.tin}</td>
										<td className="px-2 py-2">{row.reason}</td>
										<td className="px-2 py-2 text-right">{row.vatable}</td>
										<td className="px-2 py-2 text-right">{row.vat}</td>
										<td className="px-2 py-2 text-right">{row.exempt}</td>
										<td className="px-2 py-2 text-right">{row.zeroRated}</td>
										<td className="px-2 py-2 text-right font-semibold">{row.totalAmount}</td>
										<td className="px-2 py-2">{row.reversalJournal}</td>
										<td className="px-2 py-2">{row.preparedBy}</td>
									</tr>
								))}
							</tbody>
							{totals ? (
								<tfoot>
									<tr className="bg-muted/40 font-semibold">
										<td className="px-2 py-2" colSpan={8}>
											Totals
										</td>
										<td className="px-2 py-2 text-right">{totals.vatable}</td>
										<td className="px-2 py-2 text-right">{totals.vat}</td>
										<td className="px-2 py-2 text-right">{totals.exempt}</td>
										<td className="px-2 py-2 text-right">{totals.zeroRated}</td>
										<td className="px-2 py-2 text-right">{totals.totalAmount}</td>
										<td colSpan={2} />
									</tr>
								</tfoot>
							) : null}
						</table>
					</RecordTableViewport>
				) : null}
			</div>
		</PsmsModulePage>
	)
}
