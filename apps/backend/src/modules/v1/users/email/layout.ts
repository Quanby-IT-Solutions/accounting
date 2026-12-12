import { BRAND_IDENTITY, BRAND_NAME } from "@repo/contracts/product-identity"

import { EMAIL_THEME } from "./theme"
import type { EmailLayoutParams } from "./types"

export function buildEmailLayout(params: EmailLayoutParams): string {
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

	const actions =
		primaryActionLabel && primaryActionHref
			? `
				<div class="actions">
					<a href="${primaryActionHref}" class="btn btn-primary">${primaryActionLabel}</a>
					${
						secondaryActionLabel && secondaryActionHref
							? `<a href="${secondaryActionHref}" class="btn btn-secondary">${secondaryActionLabel}</a>`
							: ""
					}
				</div>
			`
			: ""

	const noticeBlock = notice ? `<div class="notice">${notice}</div>` : ""

	return `
		<!DOCTYPE html>
		<html lang="en">
		<head>
			<meta charset="UTF-8">
			<meta name="viewport" content="width=device-width, initial-scale=1.0">
			<title>${title}</title>
			<style>
				* { margin: 0; padding: 0; box-sizing: border-box; }
				body {
					background-color: ${EMAIL_THEME.card};
					color: ${EMAIL_THEME.foreground};
					font-family: ${EMAIL_THEME.font};
					line-height: 1.6;
					padding: 24px 12px;
				}
				.wrapper {
					max-width: 640px;
					margin: 0 auto;
					background: ${EMAIL_THEME.background};
					border: 1px solid ${EMAIL_THEME.border};
					border-radius: 12px;
					overflow: hidden;
				}
				.top-accent {
					height: 4px;
					background: ${EMAIL_THEME.accent};
				}
				.header {
					padding: 24px;
					border-bottom: 1px solid ${EMAIL_THEME.border};
					text-align: center;
				}
				.logo {
					display: block;
					width: 160px;
					height: auto;
					margin: 0 auto 22px;
				}
				.title {
					font-family: ${EMAIL_THEME.headingFont};
					font-size: 24px;
					font-weight: 700;
					color: ${EMAIL_THEME.primary};
					margin-bottom: 6px;
				}
				.subtitle {
					font-size: 14px;
					color: ${EMAIL_THEME.mutedForeground};
					opacity: 0.8;
				}
				.content {
					padding: 24px;
				}
				.card {
					background: ${EMAIL_THEME.card};
					border: 1px solid ${EMAIL_THEME.border};
					border-radius: 10px;
					padding: 16px;
					margin: 16px 0;
				}
				.card h3 {
					font-family: ${EMAIL_THEME.headingFont};
					font-size: 15px;
					margin-bottom: 10px;
					color: ${EMAIL_THEME.primary};
				}
				.row {
					display: flex;
					justify-content: space-between;
					gap: 12px;
					padding: 8px 0;
					border-bottom: 1px solid ${EMAIL_THEME.border};
					font-size: 14px;
				}
				.row:last-child {
					border-bottom: 0;
				}
				.label {
					color: ${EMAIL_THEME.mutedForeground};
					opacity: 0.85;
					font-weight: 600;
				}
				.value {
					font-weight: 600;
					word-break: break-word;
				}
				.notice {
					margin-top: 14px;
					padding: 12px 14px;
					border-left: 3px solid ${EMAIL_THEME.destructive};
					background: rgba(244, 33, 46, 0.08);
					border-radius: 8px;
					font-size: 13px;
				}
				.actions {
					margin-top: 20px;
					display: flex;
					gap: 10px;
					flex-wrap: wrap;
				}
				.btn {
					display: inline-block;
					text-decoration: none;
					padding: 10px 16px;
					border-radius: 8px;
					font-size: 14px;
					font-weight: 700;
				}
				.btn-primary {
					background: ${EMAIL_THEME.primary};
					color: ${EMAIL_THEME.primaryForeground} !important;
				}
				.btn-secondary {
					background: ${EMAIL_THEME.background};
					color: ${EMAIL_THEME.foreground} !important;
					border: 1px solid ${EMAIL_THEME.border};
				}
				.footer {
					padding: 20px 24px;
					border-top: 1px solid ${EMAIL_THEME.border};
					font-size: 12px;
					color: ${EMAIL_THEME.mutedForeground};
					opacity: 0.8;
					text-align: center;
				}
				ul {
					padding-left: 18px;
					margin-top: 8px;
				}
				li {
					margin: 6px 0;
					font-size: 14px;
				}
				p {
					font-size: 14px;
					margin: 8px 0;
				}
				.italic-note {
					font-style: italic;
					color: ${EMAIL_THEME.mutedForeground};
					opacity: 0.85;
				}
				@media only screen and (max-width: 640px) {
					.header, .content, .footer { padding: 18px; }
					.title { font-size: 22px; }
					.actions { flex-direction: column; }
					.btn { width: 100%; text-align: center; }
				}
			</style>
		</head>
		<body>
			<div class="wrapper">
				<div class="top-accent"></div>
				<div class="header">
					<img src="cid:invoices-ph-logo" alt="${BRAND_NAME}" width="160" height="49" class="logo" />
					<div class="title">${title}</div>
					<div class="subtitle">${subtitle}</div>
				</div>
				<div class="content">
					${content}
					${noticeBlock}
					${actions}
				</div>
				<div class="footer">
					${BRAND_IDENTITY} • This is an automated message. Please do not reply.<br>
					&copy; ${new Date().getFullYear()} Quanby Solutions Inc. All rights reserved.
				</div>
			</div>
		</body>
		</html>
	`
}
