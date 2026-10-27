"use client"

import { useEffect } from "react"

import { authClient } from "@/services/better-auth/auth-client"

const ACTIVITY_REFRESH_INTERVAL_MS = 2 * 60 * 1000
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
		let refreshing = false
		let lastAttemptAt = Date.now()

		async function renew() {
			refreshing = true
			lastAttemptAt = Date.now()
			try {
				// A separate POST cannot be cancelled by the shared session atom's
				// background reads. Better Auth renews only when due, through our proxy.
				await authClient.$fetch("/get-session", {
					method: "POST",
					query: { disableCookieCache: true },
				})
			} catch {
				// A service outage is not a sign-out. Future activity can retry.
			} finally {
				refreshing = false
			}
		}

		const onActivity = (event: Event) => {
			if (
				!active ||
				!event.isTrusted ||
				refreshing ||
				document.visibilityState === "hidden" ||
				navigator.onLine === false ||
				Date.now() - lastAttemptAt < ACTIVITY_REFRESH_INTERVAL_MS
			)
				return
			void renew()
		}

		for (const event of ACTIVITY_EVENTS)
			window.addEventListener(event, onActivity, { passive: true })
		return () => {
			active = false
			for (const event of ACTIVITY_EVENTS) window.removeEventListener(event, onActivity)
		}
	}, [])

	return null
}
