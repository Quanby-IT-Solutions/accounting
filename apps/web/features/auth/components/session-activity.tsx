"use client"

import { useEffect } from "react"

import { authClient } from "@/services/better-auth/auth-client"

const ACTIVITY_REFRESH_INTERVAL_MS = 2 * 60 * 1000
const ACTIVITY_RETRY_DELAY_MS = 10 * 1000
const ACTIVITY_REQUEST_TIMEOUT_MS = 15 * 1000
const ACTIVITY_EVENTS = [
	"pointerdown",
	"pointermove",
	"keydown",
	"input",
	"wheel",
	"touchstart",
] as const

/** Renew through the browser only while the user is interacting with the workspace. */
export function SessionActivity() {
	useEffect(() => {
		let active = true
		let nextAttemptAt = 0
		let lastActivityAt: number | null = null
		let inFlight: AbortController | null = null
		let timeout: number | null = null

		async function renew() {
			const controller = new AbortController()
			inFlight = controller
			let onAbort = () => {}
			const aborted = new Promise<never>((_, reject) => {
				onAbort = () => reject(new Error("Session renewal cancelled"))
				controller.signal.addEventListener("abort", onAbort, { once: true })
			})
			timeout = window.setTimeout(() => controller.abort(), ACTIVITY_REQUEST_TIMEOUT_MS)
			try {
				// A separate POST cannot be cancelled by the shared session atom's
				// background reads. Better Auth renews only when due, through our proxy.
				const result = await Promise.race([
					authClient.$fetch("/get-session", {
						method: "POST",
						query: { disableCookieCache: true },
						signal: controller.signal,
					}),
					aborted,
				])
				if (active)
					nextAttemptAt =
						Date.now() + (result?.error ? ACTIVITY_RETRY_DELAY_MS : ACTIVITY_REFRESH_INTERVAL_MS)
			} catch {
				// A service outage is not a sign-out. Future activity can retry.
				if (active) nextAttemptAt = Date.now() + ACTIVITY_RETRY_DELAY_MS
			} finally {
				controller.signal.removeEventListener("abort", onAbort)
				if (inFlight === controller) {
					if (timeout !== null) window.clearTimeout(timeout)
					timeout = null
					inFlight = null
				}
			}
		}

		const renewIfDue = () => {
			if (
				!active ||
				inFlight ||
				lastActivityAt === null ||
				Date.now() - lastActivityAt > ACTIVITY_REFRESH_INTERVAL_MS ||
				document.visibilityState === "hidden" ||
				navigator.onLine === false ||
				Date.now() < nextAttemptAt
			)
				return
			void renew()
		}
		const onActivity = (event: Event) => {
			if (!active || !event.isTrusted || document.visibilityState === "hidden") return
			lastActivityAt = Date.now()
			renewIfDue()
		}
		const onRecovery = () => renewIfDue()

		for (const event of ACTIVITY_EVENTS)
			window.addEventListener(event, onActivity, { passive: true })
		window.addEventListener("online", onRecovery)
		window.addEventListener("focus", onRecovery)
		document.addEventListener("visibilitychange", onRecovery)
		return () => {
			active = false
			if (timeout !== null) window.clearTimeout(timeout)
			inFlight?.abort()
			for (const event of ACTIVITY_EVENTS) window.removeEventListener(event, onActivity)
			window.removeEventListener("online", onRecovery)
			window.removeEventListener("focus", onRecovery)
			document.removeEventListener("visibilitychange", onRecovery)
		}
	}, [])

	return null
}
