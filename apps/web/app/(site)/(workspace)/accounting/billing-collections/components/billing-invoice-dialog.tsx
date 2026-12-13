import { toast } from "sonner"

import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { downloadAccountingPdf } from "@/features/accounting-fmis/lib/accounting-report-download"
import {
	useBillingRecordQuery,
	type BillingRecord,
} from "@/features/billing-collections/api/use-billing-collections"

const dateFormatter = new Intl.DateTimeFormat("en-PH", {
	dateStyle: "medium",
	timeZone: "Asia/Manila",
})
const amountFormatter = new Intl.NumberFormat("en-PH", {
	minimumFractionDigits: 2,
	maximumFractionDigits: 2,
})

function formatDate(value: string | null) {
	if (!value) return "—"
	const date = new Date(value)
	return Number.isNaN(date.getTime()) ? value : dateFormatter.format(date)
}

function invoiceMetadata(bill: BillingRecord) {
	return [
		["Billed To", bill.payeeName],
		["Payment Reference", bill.paymentReferenceNo ?? "—"],
		["Fund Code", bill.fundCode],
		["Date Created", formatDate(bill.createdAt)],
		["Due Date", formatDate(bill.dueDate)],
		["Fiscal Year", bill.fiscalYear ?? "—"],
	] as const
}

function invoiceTotals(bill: BillingRecord) {
	return [
		["Bill Total", bill.totalAmount],
		["Amount Collected", bill.amountCollected],
		["Outstanding Balance", bill.outstandingBalance],
	] as const
}

async function downloadInvoice(bill: BillingRecord) {
	await downloadAccountingPdf({
		fileName: `Billing-Invoice-${bill.billNo}`,
		title: `Billing Invoice ${bill.billNo}`,
		subtitle: [
			...invoiceMetadata(bill).map(([label, value]) => `${label}: ${value === "—" ? "" : value}`),
			`Status: ${bill.status}`,
		].join("\n"),
		columns: ["Line / Receipt No.", "Description", "Amount (PHP)"],
		rows: [
			...bill.lineItems.map(line => [
				line.lineNo,
				line.description,
				amountFormatter.format(Number(line.amount)),
			]),
			...invoiceTotals(bill).map(([label, value]) => [
				"",
				label,
				amountFormatter.format(Number(value)),
			]),
			...bill.collections.map(collection => [
				collection.receiptNo,
				[
					"Collection",
					collection.collectionDate && formatDate(collection.collectionDate),
					collection.paymentMethod,
				]
					.filter(Boolean)
					.join(" / "),
				amountFormatter.format(Number(collection.amountCollected)),
			]),
		],
	})
}

function BillingInvoiceDocument({ bill }: { bill: BillingRecord }) {
	return (
		<div className="border-border space-y-5 border-t pt-4">
			<dl className="bg-muted/30 grid gap-x-6 gap-y-3 rounded-lg border px-4 py-3 sm:grid-cols-2 lg:grid-cols-3">
				{invoiceMetadata(bill).map(([label, value]) => (
					<div key={label} className="min-w-0">
						<dt className="text-muted-foreground text-xs">{label}</dt>
						<dd className="mt-1 font-medium wrap-anywhere">{value}</dd>
					</div>
				))}
			</dl>

			<section className="space-y-2">
				<h3 className="font-semibold">Billing Charges</h3>
				<RecordTableViewport appearance="source-document" sizing="natural">
					<table data-app-table="" className="w-full border-collapse text-sm">
						<thead className="bg-muted/40 text-muted-foreground text-left text-xs uppercase">
							<tr>
								<th scope="col" className="w-16 px-3 py-2.5">
									Line
								</th>
								<th scope="col" className="px-3 py-2.5">
									Description
								</th>
								<th scope="col" className="px-3 py-2.5 text-right">
									Amount
								</th>
							</tr>
						</thead>
						<tbody>
							{bill.lineItems.map(line => (
								<tr key={line.id} className="border-border/60 border-t">
									<td className="text-muted-foreground px-3 py-2.5">{line.lineNo}</td>
									<td className="px-3 py-2.5 wrap-anywhere">{line.description}</td>
									<td className="px-3 py-2.5 text-right font-medium whitespace-nowrap tabular-nums">
										₱{amountFormatter.format(Number(line.amount))}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</RecordTableViewport>
			</section>

			<dl className="bg-muted/30 grid gap-x-6 gap-y-3 rounded-lg border px-4 py-3 sm:grid-cols-3">
				{invoiceTotals(bill).map(([label, value]) => (
					<div key={label}>
						<dt className="text-muted-foreground text-xs">{label}</dt>
						<dd className="mt-1 text-base font-semibold tabular-nums">
							₱{amountFormatter.format(Number(value))}
						</dd>
					</div>
				))}
			</dl>

			{bill.collections.length > 0 && (
				<section className="space-y-2">
					<h3 className="font-semibold">Linked Collections</h3>
					<RecordTableViewport appearance="source-document" sizing="natural">
						<table data-app-table="" className="w-full border-collapse text-sm">
							<thead className="bg-muted/40 text-muted-foreground text-left text-xs uppercase">
								<tr>
									<th scope="col" className="px-3 py-2.5">
										Receipt No.
									</th>
									<th scope="col" className="px-3 py-2.5">
										Date
									</th>
									<th scope="col" className="px-3 py-2.5">
										Method
									</th>
									<th scope="col" className="px-3 py-2.5 text-right">
										Amount
									</th>
								</tr>
							</thead>
							<tbody>
								{bill.collections.map(collection => (
									<tr key={collection.id} className="border-border/60 border-t">
										<td className="px-3 py-2.5 font-mono text-xs wrap-anywhere">
											{collection.receiptNo ?? "—"}
										</td>
										<td className="px-3 py-2.5">{formatDate(collection.collectionDate)}</td>
										<td className="px-3 py-2.5">{collection.paymentMethod ?? "—"}</td>
										<td className="px-3 py-2.5 text-right font-medium whitespace-nowrap tabular-nums">
											₱{amountFormatter.format(Number(collection.amountCollected))}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</RecordTableViewport>
				</section>
			)}
		</div>
	)
}

export function BillingInvoiceDialog({ id, onClose }: { id: number; onClose: () => void }) {
	const { data: bill, error, isPending, refetch } = useBillingRecordQuery(id)

	return (
		<Dialog
			open
			onOpenChange={open => {
				if (!open) onClose()
			}}
		>
			<DialogContent className="sm:max-w-3xl sm:p-6">
				<DialogHeader>
					<DialogTitle className="text-xl font-semibold">Billing Invoice</DialogTitle>
					<DialogDescription>
						{bill ? `${bill.billNo} · ${bill.status}` : "Saved billing record"}
					</DialogDescription>
				</DialogHeader>
				{isPending && (
					<p role="status" className="text-muted-foreground">
						Loading billing invoice…
					</p>
				)}
				{error && (
					<div className="flex items-center justify-between gap-3">
						<p role="alert">{getApiErrorMessage(error, "Could not load the billing invoice.")}</p>
						<Button variant="outline" onClick={() => void refetch()}>
							Retry
						</Button>
					</div>
				)}
				{bill && (
					<>
						<BillingInvoiceDocument bill={bill} />
						<DialogFooter className="-mx-4 -mb-4 sm:-mx-6 sm:-mb-6">
							<Button
								onClick={() =>
									void downloadInvoice(bill).catch(error =>
										toast.error(
											getApiErrorMessage(error, "Could not download the billing invoice.")
										)
									)
								}
							>
								Download Billing Invoice PDF
							</Button>
						</DialogFooter>
					</>
				)}
			</DialogContent>
		</Dialog>
	)
}
