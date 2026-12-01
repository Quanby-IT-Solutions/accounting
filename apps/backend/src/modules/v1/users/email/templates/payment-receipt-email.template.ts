import { buildEmailLayout } from "../layout"

export function buildPaymentReceiptEmail(input: {
	customerName: string
	sellerName: string
	receiptNo: string
	amount: string
	invoiceReference?: string | null
}) {
	const amount = Number(input.amount)
	const formatted = Number.isFinite(amount)
		? new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(amount)
		: input.amount
	const seller = input.sellerName.trim() || "QCAS"
	const message = buildEmailLayout({
		title: `Receipt ${input.receiptNo}`,
		subtitle: seller,
		content: `
			<p>Hello <strong>${input.customerName.trim() || "Customer"}</strong>,</p>
			<p>${seller} sent you a payment receipt through QCAS.</p>
			<div class="card">
				<h3>Receipt summary</h3>
				<div class="row"><span class="label">Receipt no.:</span> <span class="value">${input.receiptNo}</span></div>
				${input.invoiceReference ? `<div class="row"><span class="label">Invoice:</span> <span class="value">${input.invoiceReference}</span></div>` : ""}
				<div class="row"><span class="label">Amount:</span> <span class="value">${formatted}</span></div>
			</div>
			<p class="italic-note">The receipt PDF is attached to this email.</p>
		`,
	})
	return {
		subject: `Receipt ${input.receiptNo} from ${seller}`,
		fromName: `${seller} via QCAS`,
		...message,
	}
}
