/**
 * Inline colors are the light-theme values declared in
 * apps/web/core/styles/globals.css. Email clients do not read those variables.
 */
const QCAS_EMAIL = {
	brandNavy: "#214984", // --brand-navy, --primary
	brandGold: "#ffc038", // --brand-gold
	background: "#ffffff", // --background, --card
	foreground: "#171717", // --foreground
	muted: "#f7f7f7", // --muted
	mutedForeground: "#666666", // --muted-foreground
	border: "#e5e5e5", // --border
	primaryForeground: "#ffffff", // --primary-foreground
} as const

export type InvoiceDeliveryEmailInput = {
	customerName: string
	sellerName: string
	sellerAddress?: string | null
	sellerEmail?: string | null
	sellerPhone?: string | null
	invoiceNo: string
	invoiceDate?: string | null
	dueDate?: string | null
	totalAmountDue: string
	status: string
	viewUrl: string
	downloadUrl: string
	logoSrc: string
}

function escapeHtml(value: string) {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
}

function peso(value: string) {
	const amount = Number(value)
	if (!Number.isFinite(amount)) return value
	return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(amount)
}

function statusLabel(status: string) {
	if (status === "voided" || status === "cancelled" || status === "refunded") return "Void"
	if (status === "posted") return "Posted"
	return status.replaceAll("_", " ")
}

export function buildInvoiceDeliveryEmail(input: InvoiceDeliveryEmailInput) {
	const customer = escapeHtml(input.customerName.trim() || "Customer")
	const seller = escapeHtml(input.sellerName.trim() || "QCAS")
	const invoiceNo = escapeHtml(input.invoiceNo)
	const invoiceDate = escapeHtml(input.invoiceDate?.trim() || "—")
	const dueDate = input.dueDate?.trim() ? escapeHtml(input.dueDate.trim()) : ""
	const total = escapeHtml(peso(input.totalAmountDue))
	const status = escapeHtml(statusLabel(input.status))
	const viewUrl = escapeHtml(input.viewUrl)
	const downloadUrl = escapeHtml(input.downloadUrl)
	const contact = [input.sellerAddress, input.sellerPhone, input.sellerEmail]
		.map(value => value?.trim())
		.filter((value): value is string => Boolean(value))
		.map(escapeHtml)
	const year = new Date().getFullYear()
	const subject = `Invoice ${input.invoiceNo} from ${input.sellerName.trim() || "QCAS"}`
	const text = [
		`Hello ${input.customerName.trim() || "Customer"},`,
		"",
		`${input.sellerName.trim() || "Your seller"} sent you invoice ${input.invoiceNo} through QCAS - Quanby Computerized Accounting System.`,
		"",
		`Invoice no.: ${input.invoiceNo}`,
		`Date: ${input.invoiceDate?.trim() || "—"}`,
		dueDate ? `Due date: ${input.dueDate}` : "",
		`Total amount due: ${peso(input.totalAmountDue)}`,
		`Status: ${statusLabel(input.status)}`,
		"",
		`View invoice: ${input.viewUrl}`,
		`Download PDF: ${input.downloadUrl}`,
		"The PDF is also attached to this email. This link expires in 7 days.",
		"",
		contact.length
			? `Seller: ${[input.sellerAddress, input.sellerPhone, input.sellerEmail].filter(Boolean).join(" · ")}`
			: "",
		"",
		"Sent via QCAS by Quanby Solutions Inc.",
		"Please do not reply to this email. Contact the seller if you need help with this invoice.",
		`© ${year} Quanby Solutions Inc.`,
	]
		.filter(line => line !== "")
		.join("\n")

	const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:${QCAS_EMAIL.muted};color:${QCAS_EMAIL.foreground};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${QCAS_EMAIL.muted};padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:${QCAS_EMAIL.background};border:1px solid ${QCAS_EMAIL.border};border-collapse:collapse;">
<tr><td style="height:4px;background:${QCAS_EMAIL.brandGold};font-size:0;line-height:0;">&nbsp;</td></tr>
<tr><td style="padding:24px 28px 16px;background:${QCAS_EMAIL.brandNavy};">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="padding-right:12px;"><img src="${escapeHtml(input.logoSrc)}" width="48" height="48" alt="QCAS" style="display:block;border:0;border-radius:8px;width:48px;height:48px;"></td>
<td style="color:${QCAS_EMAIL.primaryForeground};font-family:Arial,Helvetica,sans-serif;">
<div style="font-size:18px;font-weight:700;line-height:1.2;">QCAS</div>
<div style="font-size:12px;line-height:1.4;opacity:0.9;">Quanby Computerized Accounting System</div>
<div style="font-size:11px;line-height:1.4;opacity:0.8;">by Quanby Solutions Inc.</div>
</td>
</tr></table>
</td></tr>
<tr><td style="padding:28px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:${QCAS_EMAIL.foreground};">
<p style="margin:0 0 12px;">Hello ${customer},</p>
<p style="margin:0 0 20px;">${seller} sent you an invoice through QCAS.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${QCAS_EMAIL.muted};border:1px solid ${QCAS_EMAIL.border};border-collapse:collapse;">
<tr><td style="padding:16px 18px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:${QCAS_EMAIL.foreground};">
<div style="font-size:12px;letter-spacing:0.04em;text-transform:uppercase;color:${QCAS_EMAIL.mutedForeground};">Invoice summary</div>
<div style="font-size:18px;font-weight:700;margin:4px 0 12px;">${invoiceNo}</div>
<div><strong>Seller:</strong> ${seller}</div>
<div><strong>Date:</strong> ${invoiceDate}</div>
${dueDate ? `<div><strong>Due date:</strong> ${dueDate}</div>` : ""}
<div><strong>Total amount due:</strong> ${total}</div>
<div><strong>Status:</strong> ${status}</div>
</td></tr>
</table>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 8px;">
<tr><td style="padding-bottom:8px;">
<a href="${viewUrl}" style="display:inline-block;background:${QCAS_EMAIL.brandNavy};color:${QCAS_EMAIL.primaryForeground};font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:700;text-decoration:none;padding:12px 18px;border-radius:6px;">View invoice</a>
</td></tr>
<tr><td>
<a href="${downloadUrl}" style="display:inline-block;background:${QCAS_EMAIL.background};color:${QCAS_EMAIL.brandNavy};font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:700;text-decoration:none;padding:11px 16px;border:1px solid ${QCAS_EMAIL.brandNavy};border-radius:6px;">Download PDF</a>
</td></tr>
</table>
<p style="margin:16px 0 0;font-size:13px;color:${QCAS_EMAIL.mutedForeground};">The invoice PDF is attached to this email. The customer link expires in 7 days.</p>
${
	contact.length
		? `<p style="margin:16px 0 0;font-size:13px;"><strong>Seller contact</strong><br>${contact.join("<br>")}</p>`
		: ""
}
</td></tr>
<tr><td style="padding:16px 28px 24px;border-top:1px solid ${QCAS_EMAIL.border};font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:${QCAS_EMAIL.mutedForeground};">
Sent via QCAS by Quanby Solutions Inc.<br>
Please do not reply to this email. Contact the seller if you need help with this invoice.<br>
&copy; ${year} Quanby Solutions Inc.
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`

	return { subject, html, text }
}
