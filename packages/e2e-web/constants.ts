import path from "node:path"

// Playwright transpiles this package to CommonJS, where __dirname exists.
const HERE = __dirname

/** Checkout-local and git-ignored. Never the OS temp dir, which other processes can write. */
export const AUTH_DIR = path.join(HERE, ".auth")

/**
 * Written by `seed:invoicing --credentials-file` (mode 0600) inside the
 * harness-owned database. Read by the specs; never logged or uploaded.
 */
export const DEMO_ACCOUNTS_FILE = path.join(AUTH_DIR, "demo-accounts.json")

/** Stored browser session of the North client administrator. */
export const AUTH_FILE = path.join(AUTH_DIR, "session.json")

/** `quanby-accounting.session_token`, or its `__Secure-` variant over HTTPS. */
export const SESSION_COOKIE = /^(__Secure-)?quanby-accounting\.session_token$/

export const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3001"
export const BACKEND_URL = process.env.E2E_BACKEND_URL ?? "http://localhost:3000"
