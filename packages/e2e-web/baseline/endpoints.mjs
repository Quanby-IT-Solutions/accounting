/**
 * SYNC-2 endpoint list. Owned by SYNC-2; other tickets may only add entries,
 * in their own PR (docs/DOMAIN-MODEL.md ownership table).
 *
 * `target`: "backend" (direct) or "web" (through the web app, which proxies /api).
 * `auth`: send the North client administrator's session cookie.
 * Paths with no seeded record (buyer token, PDF id) record the not-found shape.
 */
export const ENDPOINTS = [
	{ name: "health", target: "backend", method: "GET", path: "/api/v1/health" },
	{ name: "api docs", target: "backend", method: "GET", path: "/api/v1/docs" },
	{ name: "openapi spec", target: "backend", method: "GET", path: "/api/v1/spec.json" },
	{ name: "auth openapi", target: "backend", method: "GET", path: "/api/v1/auth/open-api" },
	{ name: "sign-in good", target: "backend", method: "POST", path: "/api/v1/auth/sign-in/email", signIn: "good" },
	{ name: "sign-in bad", target: "backend", method: "POST", path: "/api/v1/auth/sign-in/email", signIn: "bad" },
	{ name: "get-session (signed in)", target: "backend", method: "GET", path: "/api/v1/auth/get-session", auth: true },
	{ name: "get-session (anonymous)", target: "backend", method: "GET", path: "/api/v1/auth/get-session" },
	{ name: "invoice list (signed in)", target: "web", method: "GET", path: "/api/v1/sales-invoice-official-receipt/invoices", auth: true },
	{ name: "invoice list (anonymous)", target: "backend", method: "GET", path: "/api/v1/sales-invoice-official-receipt/invoices" },
	{ name: "buyer link (unknown token)", target: "backend", method: "GET", path: "/api/v1/einvoice/buyer/sync2-unknown-token-0000000000" },
	{ name: "pdf preview (unknown id)", target: "backend", method: "POST", path: "/api/v1/accounting/invoice-pdf", auth: true, json: { id: 999999999, mode: "preview" } },
	{ name: "dashboard (anonymous)", target: "web", method: "GET", path: "/dashboard" },
	{ name: "dashboard (signed in)", target: "web", method: "GET", path: "/dashboard", auth: true },
	{ name: "offline worker", target: "web", method: "GET", path: "/offline-worker.js" },
	{ name: "malformed json", target: "backend", method: "POST", path: "/api/v1/auth/sign-in/email", raw: '{"email": ' },
	{ name: "oversized json", target: "backend", method: "POST", path: "/api/v1/sales-invoice-official-receipt/invoices", auth: true, oversized: 3 * 1024 * 1024 },
	{ name: "unknown route", target: "backend", method: "GET", path: "/api/v1/sync2-no-such-route" },
]
