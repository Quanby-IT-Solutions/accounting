import { EMAIL_THEME } from "./theme"
import type { EmailLayoutParams } from "./types"

function escapeHtml(value: string) {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
}

function plainText(value: string) {
	return value
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<\/p>/gi, "\n")
		.replace(/<\/(div|li|h3)>/gi, "\n")
		.replace(/<li>/gi, "- ")
		.replace(/<[^>]+>/g, "")
		.replace(/&amp;/g, "&")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/\n{3,}/g, "\n\n")
		.trim()
}

export function buildEmailLayout(params: EmailLayoutParams): { html: string; text: string } {
	const {
		title,
		subtitle,
		content,
		primaryActionLabel,
		primaryActionHref,
		secondaryActionLabel,
		secondaryActionHref,
		notice,
	} = params
	const year = new Date().getFullYear()
	const safeTitle = escapeHtml(title)
	const safeSubtitle = escapeHtml(subtitle)
	const actions = [
		primaryActionLabel && primaryActionHref
			? `<tr><td style="padding-bottom:8px;"><a href="${escapeHtml(primaryActionHref)}" style="display:inline-block;background:${EMAIL_THEME.brandNavy};color:${EMAIL_THEME.primaryForeground};font-family:${EMAIL_THEME.font};font-size:14px;font-weight:700;text-decoration:none;padding:12px 18px;border-radius:6px;">${escapeHtml(primaryActionLabel)}</a></td></tr>`
			: "",
		secondaryActionLabel && secondaryActionHref
			? `<tr><td><a href="${escapeHtml(secondaryActionHref)}" style="display:inline-block;background:${EMAIL_THEME.background};color:${EMAIL_THEME.brandNavy};font-family:${EMAIL_THEME.font};font-size:14px;font-weight:700;text-decoration:none;padding:11px 16px;border:1px solid ${EMAIL_THEME.brandNavy};border-radius:6px;">${escapeHtml(secondaryActionLabel)}</a></td></tr>`
			: "",
	]
		.filter(Boolean)
		.join("")
	const noticeBlock = notice
		? `<p style="margin:16px 0 0;padding:12px 14px;border-left:3px solid ${EMAIL_THEME.brandNavy};background:${EMAIL_THEME.muted};font-size:13px;line-height:1.5;">${escapeHtml(notice)}</p>`
		: ""
	const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safeTitle}</title>
<style>
.card{background:${EMAIL_THEME.muted};border:1px solid ${EMAIL_THEME.border};padding:16px 18px;margin:16px 0;}
.card h3{margin:0 0 8px;font-size:15px;}
.row{padding:6px 0;border-bottom:1px solid ${EMAIL_THEME.border};font-size:14px;}
.row:last-child{border-bottom:0;}
.label{color:${EMAIL_THEME.mutedForeground};font-weight:700;}
p{margin:8px 0;font-size:15px;line-height:1.5;}
.italic-note{color:${EMAIL_THEME.mutedForeground};font-size:13px;}
ul{margin:8px 0 0;padding-left:18px;}
li{margin:6px 0;font-size:14px;}
</style>
</head>
<body style="margin:0;padding:0;background:${EMAIL_THEME.muted};color:${EMAIL_THEME.foreground};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${EMAIL_THEME.muted};padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:${EMAIL_THEME.background};border:1px solid ${EMAIL_THEME.border};border-collapse:collapse;">
<tr><td style="height:4px;background:${EMAIL_THEME.brandGold};font-size:0;line-height:0;">&nbsp;</td></tr>
<tr><td style="padding:24px 28px 16px;background:${EMAIL_THEME.brandNavy};">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="padding-right:12px;"><img src="cid:qcas-logo" width="48" height="48" alt="QCAS" style="display:block;border:0;border-radius:8px;width:48px;height:48px;"></td>
<td style="color:${EMAIL_THEME.primaryForeground};font-family:${EMAIL_THEME.font};">
<div style="font-size:18px;font-weight:700;line-height:1.2;">QCAS</div>
<div style="font-size:12px;line-height:1.4;">Quanby Computerized Accounting System</div>
<div style="font-size:11px;line-height:1.4;">by Quanby Solutions Inc.</div>
</td>
</tr></table>
</td></tr>
<tr><td style="padding:28px;font-family:${EMAIL_THEME.font};color:${EMAIL_THEME.foreground};">
<div style="font-size:20px;font-weight:700;line-height:1.3;">${safeTitle}</div>
<div style="margin:4px 0 16px;font-size:13px;color:${EMAIL_THEME.mutedForeground};">${safeSubtitle}</div>
${content}
${noticeBlock}
${actions ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:20px;">${actions}</table>` : ""}
</td></tr>
<tr><td style="padding:16px 28px 24px;border-top:1px solid ${EMAIL_THEME.border};font-family:${EMAIL_THEME.font};font-size:12px;line-height:1.5;color:${EMAIL_THEME.mutedForeground};">
Sent via QCAS by Quanby Solutions Inc.<br>
Please do not reply to this email.<br>
&copy; ${year} Quanby Solutions Inc.
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`
	const text = [
		"QCAS - Quanby Computerized Accounting System",
		"by Quanby Solutions Inc.",
		"",
		title,
		subtitle,
		"",
		plainText(content),
		notice ? `\n${notice}` : "",
		primaryActionLabel && primaryActionHref ? `\n${primaryActionLabel}: ${primaryActionHref}` : "",
		secondaryActionLabel && secondaryActionHref
			? `${secondaryActionLabel}: ${secondaryActionHref}`
			: "",
		"",
		"Sent via QCAS by Quanby Solutions Inc.",
		"Please do not reply to this email.",
		`© ${year} Quanby Solutions Inc.`,
	]
		.filter(line => line !== "")
		.join("\n")
	return { html, text }
}
