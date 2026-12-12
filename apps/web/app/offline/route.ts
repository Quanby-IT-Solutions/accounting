import { createHash } from "node:crypto"

import { offlineShellHtml } from "@/features/offline/lib/offline-shell"

function inlineHash(html: string, tag: "style" | "script") {
	const start = html.indexOf(`<${tag}>`) + tag.length + 2
	const end = html.indexOf(`</${tag}>`, start)
	return `'sha256-${createHash("sha256").update(html.slice(start, end)).digest("base64")}'`
}

export function GET() {
	// This is a static shell. Authenticated records and drafts are read from IndexedDB at runtime.
	const html = offlineShellHtml()
	return new Response(html, {
		headers: {
			"Content-Type": "text/html; charset=utf-8",
			"Cache-Control": "no-store",
			"Content-Security-Policy": [
				"default-src 'none'",
				`script-src ${inlineHash(html, "script")}`,
				`style-src ${inlineHash(html, "style")}`,
				"img-src 'self'",
				"font-src 'self'",
				"connect-src 'self'",
				"base-uri 'none'",
				"form-action 'none'",
				"frame-ancestors 'none'",
			].join("; "),
			"X-QAcctg-Offline-Shell": "1",
			"X-Content-Type-Options": "nosniff",
		},
	})
}
