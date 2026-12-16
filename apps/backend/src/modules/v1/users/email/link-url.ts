/**
 * The site that links in emails open. EMAIL_LINK_URL lets a local backend email
 * people links to the live site; unset, links follow FRONTEND_URL as before.
 */
export function emailLinkUrl(): string {
	const configured = process.env.EMAIL_LINK_URL?.trim() || process.env.FRONTEND_URL?.trim()
	return (configured || "http://localhost:3001").replace(/\/+$/, "")
}
