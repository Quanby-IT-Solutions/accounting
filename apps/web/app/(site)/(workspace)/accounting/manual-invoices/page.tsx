"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"

import { philippineDay } from "@repo/contracts/downtime-invoice-report"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { orpc } from "@/services/orpc/client"

export default function ManualInvoicesPage() {
	const today = philippineDay(new Date().toISOString())
	const [from, setFrom] = useState(`${today.slice(0, 8)}01`)
	const [to, setTo] = useState(today)
	const [period, setPeriod] = useState({ from, to })
	const schema = useQuery({ ...orpc.einvoiceFunctional.schemaStatus.queryOptions(), retry: false })
	const report = useQuery({
		...orpc.einvoiceFunctional.manualInvoices.queryOptions({ input: period }),
		enabled: schema.data?.birFunctional === true,
		retry: false,
	})
	const rows = report.data ?? []

	return (
		<main className="space-y-6 p-4" aria-labelledby="manual-invoice-title">
			<div>
				<h1 id="manual-invoice-title" className="text-xl font-semibold">
					Manual Invoices During Downtime
				</h1>
				<p className="text-muted-foreground text-sm">
					Read-only history of paper invoices previously recorded in the system.
				</p>
			</div>
			<section className="space-y-2 rounded-md border p-4" data-testid="paper-posting-gate">
				<h2 className="text-sm font-semibold">Paper invoice posting is gated</h2>
				<p className="text-muted-foreground text-sm">
					Financial replacement and new electronic issuance from paper remain gated. The approved
					paper register preserves source evidence and offers authenticated non-posting PDF copies.
					Existing records remain available below.
				</p>
				<p className="text-sm">
					<a className="underline" href="/accounting/reports/invoices-issued-during-downtime">
						Open the report-only paper register
					</a>
				</p>
				<p className="text-muted-foreground text-xs">
					The paper original remains authoritative. The register preserves its serial, date and
					amounts; copies are generated from saved source facts and are not original scans. It does
					not issue an electronic invoice, post a journal or record a payment.
				</p>
			</section>
			<form
				className="flex flex-wrap items-end gap-3"
				onSubmit={event => {
					event.preventDefault()
					setPeriod({ from, to })
				}}
			>
				<div className="space-y-1.5">
					<Label htmlFor="manual-report-from">From</Label>
					<Input
						id="manual-report-from"
						type="date"
						value={from}
						onChange={event => setFrom(event.target.value)}
					/>
				</div>
				<div className="space-y-1.5">
					<Label htmlFor="manual-report-to">To</Label>
					<Input
						id="manual-report-to"
						type="date"
						value={to}
						onChange={event => setTo(event.target.value)}
					/>
				</div>
				<Button type="submit" variant="outline">
					Filter
				</Button>
				<Button type="button" variant="outline" onClick={() => window.print()}>
					Print
				</Button>
			</form>
			{schema.isPending ? (
				<p role="status" className="text-muted-foreground text-sm">
					Loading paper invoice history availability…
				</p>
			) : schema.isError ? (
				<p role="alert" className="text-destructive text-sm">
					Paper invoice history availability could not be checked.
				</p>
			) : schema.data && !schema.data.birFunctional ? (
				<p role="status" className="rounded-md border p-4 text-sm">
					Paper invoice history is unavailable for this database. Existing records are preserved.
				</p>
			) : report.isLoading ? (
				<p role="status" className="text-muted-foreground text-sm">
					Loading manual invoices…
				</p>
			) : report.isError ? (
				<p role="alert" className="text-destructive text-sm">
					Unable to load the downtime report.
				</p>
			) : rows.length === 0 ? (
				<p className="text-muted-foreground rounded-md border border-dashed p-6 text-sm">
					No manual invoices are recorded for this period.
				</p>
			) : (
				<div className="overflow-x-auto rounded-md border">
					<table className="w-full text-sm">
						<thead className="bg-muted/40 text-left">
							<tr>
								{[
									"Date",
									"Manual serial",
									"Recorded invoice reference",
									"Downtime",
									"Reason",
									"Status",
									"Gross",
									"Net",
								].map(heading => (
									<th key={heading} className="px-3 py-2 font-medium">
										{heading}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{rows.map(row => (
								<tr key={row.id} className="border-t">
									<td className="px-3 py-2">{row.transactionDate}</td>
									<td className="px-3 py-2">{row.manualSerial}</td>
									<td className="px-3 py-2">{row.invoiceNo}</td>
									<td className="px-3 py-2">
										{row.downtimeFrom} to {row.downtimeTo}
									</td>
									<td className="px-3 py-2">{row.downtimeReason}</td>
									<td className="px-3 py-2">{row.status}</td>
									<td className="px-3 py-2 text-right">{row.grossAmount}</td>
									<td className="px-3 py-2 text-right">{row.netAmount}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
		</main>
	)
}
