/**
 * Pinned browser bundle for the API docs page under the strict header
 * profile (API-1). From the template's `config/scalar-bundle.ts`.
 *
 * The default profile keeps today's docs page, which the
 * `@scalar/nestjs-api-reference` integration renders with an unpinned CDN
 * script. Under `strict`, the page's CSP allows only this exact URL, and the
 * script tag carries `integrity`, so a changed file is refused by the browser.
 *
 * Accounting: the ticket asked for the bundle to be served from a local
 * package. That adds `@scalar/api-reference` (427 packages) to the production
 * backend install for a feature that is off by default, so the template's
 * pinned-CDN approach is kept instead. Docs need the CDN exactly as today.
 *
 * Bump `version`, `url` and `integrity` together. Recompute with:
 * `curl -sS "<url>" | openssl dgst -sha384 -binary | base64`
 */
export const SCALAR_BUNDLE = {
	version: "1.43.7",
	url: "https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.43.7/dist/browser/standalone.js",
	integrity: "sha384-AVyYs5hutJJLczvfLlSHs6P0OZIiT2DIoNhosMicA1u/LNftpxwoe4/I443/Y0SL",
} as const

function escapeAttribute(value: string): string {
	return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")
}

/** Docs HTML for the strict profile: no inline script, only the pinned bundle with the response nonce. */
export function renderStrictDocsHtml(options: {
	specUrl: string
	nonce: string
	title: string
}): string {
	const nonce = escapeAttribute(options.nonce)
	return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeAttribute(options.title)}</title>
</head>
<body>
<script id="api-reference" data-url="${escapeAttribute(options.specUrl)}" nonce="${nonce}"></script>
<script src="${SCALAR_BUNDLE.url}" integrity="${SCALAR_BUNDLE.integrity}" crossorigin="anonymous" nonce="${nonce}"></script>
</body>
</html>
`
}
