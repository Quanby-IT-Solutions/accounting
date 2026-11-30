"use client"

import { useEffect, useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { orpc } from "@/services/orpc/client"

export default function ManualInvoicesPage() {
	const today = new Date().toISOString().slice(0, 10)
	const [from, setFrom] = useState(`${today.slice(0, 8)}01`)
	const [to, setTo] = useState(today)
	const [period, setPeriod] = useState({ from, to })
	const schema = useQuery(orpc.einvoiceFunctional.schemaStatus.queryOptions())
	const report = useQuery({
		...orpc.einvoiceFunctional.manualInvoices.queryOptions({ input: period }),
		enabled: schema.data?.birFunctional === true,
	})
	const [serial, setSerial] = useState("")
	const [reason, setReason] = useState("")
	const [downFrom, setDownFrom] = useState(today)
	const [downTo, setDownTo] = useState(today)
	const [description, setDescription] = useState("")
	const [amount, setAmount] = useState("")
	const [companyId, setCompanyId] = useState("")
	const [companyError, setCompanyError] = useState<string | null>(null)
	const [formError, setFormError] = useState<string | null>(null)
	useEffect(() => {
		const controller = new AbortController()
		fetch("/api/setup/issuing-scope", { cache: "no-store", signal: controller.signal })
			.then(async response => {
				if (!response.ok) throw new Error("Unable to load the signed-in company.")
				return response.json()
			})
			.then((data: { companyId?: string }) => {
				if (!data.companyId)
					throw new Error("Complete Company Profile before recording a manual invoice.")
				setCompanyId(data.companyId)
			})
			.catch(error => {
				if (!controller.signal.aborted)
					setCompanyError(
						error instanceof Error ? error.message : "Unable to load the signed-in company."
					)
			})
		return () => controller.abort()
	}, [])
	const createInvoice = useMutation(orpc.salesInvoices.create.mutationOptions())
	const rows = report.data ?? []

	async function record(event: React.FormEvent) {
		event.preventDefault()
		setFormError(null)
		const price = Number(amount)
		if (!companyId.trim() || !serial.trim() || reason.trim().length < 3 || !description.trim()) {
			setFormError(companyError || "Enter the manual serial, downtime reason, and what was sold.")
			return
		}
		if (!Number.isFinite(price) || price <= 0) {
			setFormError("Enter an amount greater than zero.")
			return
		}
		try {
			await createInvoice.mutateAsync({
				companyId: companyId.trim(),
				transactionDate: today,
				salesType: "cash",
				documentType: "sales_invoice",
				manualSerial: serial.trim(),
				downtimeReason: reason.trim(),
				downtimeFrom: downFrom,
				downtimeTo: downTo,
				lineItems: [
					{
						description: description.trim(),
						quantity: "1",
						unitPrice: price.toFixed(2),
						vatInclusive: true,
					},
				],
			})
			setSerial("")
			setDescription("")
			setAmount("")
			await report.refetch()
		} catch (failure) {
			setFormError(
				failure instanceof Error ? failure.message : "The manual invoice was not posted."
			)
		}
	}

	return (
		<main className="space-y-6 p-4" aria-labelledby="manual-invoice-title">
			<div>
				<h1 id="manual-invoice-title" className="text-xl font-semibold">
					Manual Invoices During Downtime
				</h1>
				<p className="text-muted-foreground text-sm">
					Record a pre-printed or loose-leaf invoice with its own serial, then post it through the
					normal sales invoice books.
				</p>
			</div>
			<form
				className="grid gap-3 rounded-md border p-4 sm:grid-cols-2"
				onSubmit={event => void record(event)}
			>
				{companyError ? (
					<p role="alert" className="text-destructive text-sm sm:col-span-2">
						{companyError}
					</p>
				) : !companyId ? (
					<p role="status" className="text-muted-foreground text-sm sm:col-span-2">
						Loading the signed-in company…
					</p>
				) : null}
				<div className="space-y-1.5">
					<Label htmlFor="manual-serial">Manual serial number</Label>
					<Input
						id="manual-serial"
						value={serial}
						onChange={event => setSerial(event.target.value)}
					/>
				</div>
				<div className="space-y-1.5">
					<Label htmlFor="manual-amount">Amount</Label>
					<Input
						id="manual-amount"
						inputMode="decimal"
						value={amount}
						onChange={event => setAmount(event.target.value)}
					/>
				</div>
				<div className="space-y-1.5 sm:col-span-2">
					<Label htmlFor="manual-reason">Downtime reason</Label>
					<Input
						id="manual-reason"
						value={reason}
						onChange={event => setReason(event.target.value)}
					/>
				</div>
				<div className="space-y-1.5">
					<Label htmlFor="manual-from">Downtime from</Label>
					<Input
						id="manual-from"
						type="date"
						value={downFrom}
						onChange={event => setDownFrom(event.target.value)}
					/>
				</div>
				<div className="space-y-1.5">
					<Label htmlFor="manual-to">Downtime to</Label>
					<Input
						id="manual-to"
						type="date"
						value={downTo}
						onChange={event => setDownTo(event.target.value)}
					/>
				</div>
				<div className="space-y-1.5 sm:col-span-2">
					<Label htmlFor="manual-description">Description</Label>
					<Input
						id="manual-description"
						value={description}
						onChange={event => setDescription(event.target.value)}
					/>
				</div>
				{formError ? (
					<p role="alert" className="text-destructive text-sm sm:col-span-2">
						{formError}
					</p>
				) : null}
				<Button type="submit" disabled={createInvoice.isPending}>
					{createInvoice.isPending ? "Posting manual invoice…" : "Post manual invoice"}
				</Button>
			</form>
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
			{schema.data && !schema.data.birFunctional ? (
				<p role="status" className="rounded-md border p-4 text-sm">
					Manual downtime invoices need a database update. Ordinary invoice entry is unchanged.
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
									"Invoice no.",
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
