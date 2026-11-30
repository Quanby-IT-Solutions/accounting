"use client"

import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"

import { DOWNTIME_INVOICE_REPORT_NAME } from "@repo/contracts/downtime-invoice-report"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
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
import {
	Table,
	TableBody,
	TableCell,
	TableFooter,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { FinanceSummaryStrip } from "@/features/accounting-fmis/components/finance-summary-strip"
import { SourceDocumentToolbar } from "@/features/accounting-fmis/components/source-document-toolbar"
import { getQueryClient } from "@/services/tanstack-query/query-client"
import { orpc } from "@/services/orpc/client"

function today() {
	return new Date().toISOString().slice(0, 10)
}

function money(value: string | number) {
	return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(Number(value) || 0)
}

function when(value: string | null) {
	if (!value) return "—"
	const date = new Date(value)
	if (!Number.isFinite(date.getTime())) return value
	return new Intl.DateTimeFormat("en-PH", {
		timeZone: "Asia/Manila",
		dateStyle: "medium",
		timeStyle: "medium",
	}).format(date)
}

export default function DowntimeInvoicesReportPage() {
	const [from, setFrom] = useState(`${today().slice(0, 8)}01`)
	const [to, setTo] = useState(today())
	const [deviceOrUser, setDeviceOrUser] = useState("")
	const [period, setPeriod] = useState({ from, to, deviceOrUser: "" })
	const [open, setOpen] = useState(false)
	const [formError, setFormError] = useState<string | null>(null)
	const [exportError, setExportError] = useState<string | null>(null)
	const [booklet, setBooklet] = useState("")
	const [issuedAt, setIssuedAt] = useState(`${today()}T12:00`)
	const [deviceId, setDeviceId] = useState("")
	const [customerName, setCustomerName] = useState("")
	const [customerTin, setCustomerTin] = useState("")
	const [details, setDetails] = useState("")
	const [vatable, setVatable] = useState("0.00")
	const [vat, setVat] = useState("0.00")
	const [exempt, setExempt] = useState("0.00")
	const [zeroRated, setZeroRated] = useState("0.00")
	const [total, setTotal] = useState("")
	const report = useQuery(
		orpc.einvoiceFunctional.downtimeInvoices.queryOptions({
			input: {
				from: period.from,
				to: period.to,
				deviceOrUser: period.deviceOrUser || undefined,
			},
		})
	)
	const record = useMutation(orpc.einvoiceFunctional.recordDowntimePaperInvoice.mutationOptions())
	const rows = report.data?.rows ?? []
	const totals = report.data?.totals

	async function download(format: "csv" | "pdf") {
		setExportError(null)
		try {
			const file = await getQueryClient().fetchQuery(
				orpc.einvoiceFunctional.downtimeInvoiceExport.queryOptions({
					input: {
						from: period.from,
						to: period.to,
						deviceOrUser: period.deviceOrUser || undefined,
						format,
					},
				})
			)
			const bytes = Uint8Array.from(atob(file.bodyBase64), char => char.charCodeAt(0))
			const url = URL.createObjectURL(new Blob([bytes], { type: file.contentType }))
			const anchor = document.createElement("a")
			anchor.href = url
			anchor.download = file.filename
			anchor.click()
			URL.revokeObjectURL(url)
		} catch (error) {
			setExportError(error instanceof Error ? error.message : "The report was not exported.")
		}
	}

	async function savePaper(event: React.FormEvent) {
		event.preventDefault()
		setFormError(null)
		const issued = new Date(issuedAt)
		if (!Number.isFinite(issued.getTime())) {
			setFormError("Enter the date and time on the paper invoice.")
			return
		}
		try {
			await record.mutateAsync({
				bookletSerial: booklet.trim(),
				issuedAt: issued.toISOString(),
				deviceId: deviceId.trim() || undefined,
				customerName: customerName.trim() || undefined,
				customerTin: customerTin.trim() || undefined,
				details: details.trim() || undefined,
				vatable,
				vat,
				exempt,
				zeroRated,
				total: total.trim() || undefined,
			})
			setOpen(false)
			setBooklet("")
			await report.refetch()
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "The paper invoice was not recorded.")
		}
	}

	return (
		<PsmsModulePage
			title={DOWNTIME_INVOICE_REPORT_NAME}
			description="Offline electronic invoices and paper booklet invoices issued while the system was down. This report does not change posted books."
			headerChildren={
				<div className="flex flex-wrap gap-2">
					<Button type="button" variant="outline" onClick={() => setOpen(true)}>
						Record paper invoice
					</Button>
					<Button type="button" variant="outline" onClick={() => void download("csv")}>
						CSV
					</Button>
					<Button type="button" variant="outline" onClick={() => void download("pdf")}>
						PDF
					</Button>
				</div>
			}
		>
			<FinanceSummaryStrip
				items={[
					{ label: "Invoices", value: totals?.count ?? 0 },
					{ label: "VATable", value: money(totals?.vatable ?? 0) },
					{ label: "VAT", value: money(totals?.vat ?? 0) },
					{ label: "Total", value: money(totals?.total ?? 0) },
				]}
			/>
			<form
				className="mb-4"
				onSubmit={event => {
					event.preventDefault()
					setPeriod({ from, to, deviceOrUser: deviceOrUser.trim() })
				}}
			>
				<SourceDocumentToolbar
					id="downtime-search"
					search={deviceOrUser}
					onSearchChange={setDeviceOrUser}
					placeholder="Device ID or user"
					countLabel={report.data ? `${rows.length} in ${period.from} to ${period.to}` : undefined}
					onReset={() => {
						const start = `${today().slice(0, 8)}01`
						setFrom(start)
						setTo(today())
						setDeviceOrUser("")
						setPeriod({ from: start, to: today(), deviceOrUser: "" })
					}}
				>
					<div className="space-y-1.5">
						<Label htmlFor="downtime-from">From</Label>
						<Input id="downtime-from" type="date" value={from} onChange={event => setFrom(event.target.value)} />
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="downtime-to">To</Label>
						<Input id="downtime-to" type="date" value={to} onChange={event => setTo(event.target.value)} />
					</div>
					<div className="flex items-end">
						<Button type="submit">Apply</Button>
					</div>
				</SourceDocumentToolbar>
			</form>
			{exportError ? (
				<p role="alert" className="text-destructive mb-3 text-sm">
					{exportError}
				</p>
			) : null}
			{report.isError ? (
				<p role="alert" className="text-destructive text-sm">
					The downtime report could not be loaded.
				</p>
			) : (
				<div className="overflow-x-auto">
					<Table>
						<TableHeader>
							<TableRow>
								{[
									"Provisional offline no.",
									"Final SN",
									"Offline created",
									"Sync date/time",
									"Device ID",
									"Issued by",
									"Customer",
									"TIN",
									"VATable",
									"VAT",
									"Exempt",
									"Zero-rated",
									"Total",
									"Status",
									"Adjustment notice SN",
								].map(heading => (
									<TableHead key={heading}>{heading}</TableHead>
								))}
							</TableRow>
						</TableHeader>
						<TableBody>
							{rows.length === 0 ? (
								<TableRow>
									<TableCell colSpan={15}>No downtime invoices match these filters.</TableCell>
								</TableRow>
							) : (
								rows.map(row => (
									<TableRow key={row.id}>
										<TableCell>{row.provisionalNumber}</TableCell>
										<TableCell>{row.finalNumber || "—"}</TableCell>
										<TableCell>{when(row.offlineCreatedAt)}</TableCell>
										<TableCell>{when(row.syncedAt)}</TableCell>
										<TableCell>{row.deviceId || "—"}</TableCell>
										<TableCell>{row.issuedBy || "—"}</TableCell>
										<TableCell>{row.customerName || "—"}</TableCell>
										<TableCell>{row.customerTin || "—"}</TableCell>
										<TableCell>{money(row.vatable)}</TableCell>
										<TableCell>{money(row.vat)}</TableCell>
										<TableCell>{money(row.exempt)}</TableCell>
										<TableCell>{money(row.zeroRated)}</TableCell>
										<TableCell>{money(row.total)}</TableCell>
										<TableCell>{row.status}</TableCell>
										<TableCell>{row.noticeNumber || "—"}</TableCell>
									</TableRow>
								))
							)}
						</TableBody>
						{totals ? (
							<TableFooter>
								<TableRow>
									<TableCell>Totals</TableCell>
									<TableCell colSpan={7}>{totals.count} invoices</TableCell>
									<TableCell>{money(totals.vatable)}</TableCell>
									<TableCell>{money(totals.vat)}</TableCell>
									<TableCell>{money(totals.exempt)}</TableCell>
									<TableCell>{money(totals.zeroRated)}</TableCell>
									<TableCell>{money(totals.total)}</TableCell>
									<TableCell colSpan={2}></TableCell>
								</TableRow>
							</TableFooter>
						) : null}
					</Table>
				</div>
			)}
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>Record a paper invoice</DialogTitle>
						<DialogDescription>
							Encode a booklet serial issued on paper during downtime. It appears in this report and does not take an electronic invoice number.
						</DialogDescription>
					</DialogHeader>
					<form className="grid gap-3" onSubmit={event => void savePaper(event)}>
						<div className="space-y-1.5">
							<Label htmlFor="booklet-sn">Booklet serial number</Label>
							<Input id="booklet-sn" value={booklet} onChange={event => setBooklet(event.target.value)} required />
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="paper-issued">Date and time issued</Label>
							<Input id="paper-issued" type="datetime-local" value={issuedAt} onChange={event => setIssuedAt(event.target.value)} required />
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="paper-device">Device ID</Label>
							<Input id="paper-device" value={deviceId} onChange={event => setDeviceId(event.target.value)} />
						</div>
						<div className="grid gap-3 sm:grid-cols-2">
							<div className="space-y-1.5">
								<Label htmlFor="paper-customer">Customer</Label>
								<Input id="paper-customer" value={customerName} onChange={event => setCustomerName(event.target.value)} />
							</div>
							<div className="space-y-1.5">
								<Label htmlFor="paper-tin">TIN</Label>
								<Input id="paper-tin" value={customerTin} onChange={event => setCustomerTin(event.target.value)} />
							</div>
						</div>
						<div className="grid gap-3 sm:grid-cols-2">
							<div className="space-y-1.5">
								<Label htmlFor="paper-vatable">VATable</Label>
								<Input id="paper-vatable" value={vatable} onChange={event => setVatable(event.target.value)} />
							</div>
							<div className="space-y-1.5">
								<Label htmlFor="paper-vat">VAT</Label>
								<Input id="paper-vat" value={vat} onChange={event => setVat(event.target.value)} />
							</div>
							<div className="space-y-1.5">
								<Label htmlFor="paper-exempt">Exempt</Label>
								<Input id="paper-exempt" value={exempt} onChange={event => setExempt(event.target.value)} />
							</div>
							<div className="space-y-1.5">
								<Label htmlFor="paper-zero">Zero-rated</Label>
								<Input id="paper-zero" value={zeroRated} onChange={event => setZeroRated(event.target.value)} />
							</div>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="paper-total">Total</Label>
							<Input id="paper-total" value={total} placeholder="Leave blank to add the amounts" onChange={event => setTotal(event.target.value)} />
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="paper-details">Details</Label>
							<Input id="paper-details" value={details} onChange={event => setDetails(event.target.value)} />
						</div>
						{formError ? (
							<p role="alert" className="text-destructive text-sm">
								{formError}
							</p>
						) : null}
						<DialogFooter>
							<Button type="submit" disabled={record.isPending}>
								{record.isPending ? "Saving…" : "Save paper invoice"}
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>
		</PsmsModulePage>
	)
}
