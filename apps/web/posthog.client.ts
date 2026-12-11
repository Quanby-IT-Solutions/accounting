/**
 * OBS-5: browser PostHog. next.config.ts adds this file to the client entry
 * only when NEXT_PUBLIC_POSTHOG_ENABLED=true and a token are set at build time,
 * so the default bundle contains no PostHog code.
 *
 * - Events go to the same-origin /ingest proxy.
 * - Identity is a one-way hash of the user ID and the active company ID
 *   (same hash as the backend's hashAnalyticsId); the real IDs never leave.
 * - Pageviews only: click autocapture, session recording, surveys and
 *   remote scripts are off, because on-screen text can be a TIN or an amount.
 * - Every property passes scrubEventProperties (no emails, TINs, amounts or
 *   invoice numbers), and nothing is sent from public buyer-invoice pages.
 */
/* eslint-disable no-restricted-properties */
import posthog from "posthog-js"

import { scrubEventProperties } from "@repo/observability"

const token = process.env.NEXT_PUBLIC_POSTHOG_TOKEN?.trim()
const isBuyerPage = () => window.location.pathname.startsWith("/buyer-invoice")

async function hashId(kind: "user" | "company", id: string): Promise<string | undefined> {
	// crypto.subtle needs a secure context (https or localhost); without it, stay anonymous.
	if (!globalThis.crypto?.subtle) return undefined
	const digest = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(`qeinvoicing:${kind}:${id}`)
	)
	return [...new Uint8Array(digest)]
		.map(byte => byte.toString(16).padStart(2, "0"))
		.join("")
		.slice(0, 32)
}

let identifiedAs: string | undefined

async function syncIdentity() {
	if (isBuyerPage()) return
	try {
		const response = await fetch("/api/v1/auth/get-session", { credentials: "same-origin" })
		const session = response.ok
			? ((await response.json()) as {
					user?: { id?: string; companyId?: string | null }
					session?: { activeCompanyId?: string | null }
				} | null)
			: null
		const userId = session?.user?.id
		if (!userId) {
			if (identifiedAs) posthog.reset()
			identifiedAs = undefined
			return
		}
		const distinctId = await hashId("user", userId)
		if (!distinctId) return
		if (distinctId !== identifiedAs) posthog.identify(distinctId)
		identifiedAs = distinctId
		// A platform administrator's selected company, otherwise the user's own company.
		const companyId = session?.session?.activeCompanyId ?? session?.user?.companyId
		const group = companyId ? await hashId("company", companyId) : undefined
		if (group) posthog.group("company", group)
	} catch {
		// Analytics never affects the app.
	}
}

// Never on public buyer-invoice pages: no SDK start, no flag call, no event.
if (token && typeof window !== "undefined" && !isBuyerPage()) {
	posthog.init(token, {
		api_host: "/ingest",
		ui_host: "https://us.posthog.com",
		defaults: "2026-08-30",
		person_profiles: "identified_only",
		autocapture: false,
		capture_dead_clicks: false,
		disable_session_recording: true,
		disable_surveys: true,
		disable_external_dependency_loading: true,
		before_send: event => {
			if (!event || isBuyerPage()) return null
			// `token` is PostHog's public project token, required on every event; set it aside from the scrub.
			const { token: projectToken, ...properties } = event.properties ?? {}
			return { ...event, properties: { ...scrubEventProperties(properties), token: projectToken } }
		},
	})
	void syncIdentity()
	// Re-check identity after sign-in, sign-out and company switches (all change the route).
	let lastPath = window.location.pathname
	setInterval(() => {
		if (window.location.pathname === lastPath) return
		lastPath = window.location.pathname
		void syncIdentity()
	}, 1_000)
}
