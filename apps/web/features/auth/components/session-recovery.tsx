"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"

import { PRODUCT_IDENTITY } from "@repo/contracts/product-identity"

import { Button } from "@/core/components/ui/button"

const MAX_ATTEMPTS = 3
const REQUEST_TIMEOUT_MS = 15_000

function safeDelay(value: number) {
	return Number.isFinite(value) ? Math.min(Math.max(0, value), 2_147_483_647) : 0
}

function retryDelay(headers: Headers) {
	const value = headers.get("retry-after") ?? headers.get("x-retry-after")
	if (!value) return 0
	const seconds = Number(value)
	return safeDelay(Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - Date.now())
}

function isSession(value: unknown) {
	if (!value || typeof value !== "object") return false
	const candidate = value as { user?: { id?: unknown }; session?: { id?: unknown } }
	return (
		typeof candidate.user?.id === "string" &&
		candidate.user.id.length > 0 &&
		typeof candidate.session?.id === "string" &&
		candidate.session.id.length > 0
	)
}

/** Recheck connectivity without displaying protected content or extending session expiry. */
export function SessionRecovery({ retryAfterMs = 0 }: { retryAfterMs?: number }) {
	const router = useRouter()
	const [cycle, setCycle] = useState(0)
	const [phase, setPhase] = useState<"connecting" | "waiting" | "failed" | "verified">("connecting")
	const [message, setMessage] = useState(
		"Checking your connection. Your workspace will reopen automatically."
	)
	const notBefore = useRef(0)
	const observedDelay = useRef<number | undefined>(undefined)

	useEffect(() => {
		let active = true
		let finished = false
		let inFlight = false
		let attempts = 0
		let timer: number | undefined
		let requestTimeout: number | undefined
		let controller: AbortController | undefined
		if (observedDelay.current !== retryAfterMs) {
			observedDelay.current = retryAfterMs
			notBefore.current = Math.max(notBefore.current, Date.now() + safeDelay(retryAfterMs))
		}

		function clearTimer() {
			if (timer !== undefined) window.clearTimeout(timer)
			timer = undefined
		}

		function schedule() {
			if (!active || finished || inFlight) return
			clearTimer()
			if (attempts >= MAX_ATTEMPTS) {
				setPhase("failed")
				setMessage("We couldn’t reconnect yet. Check your connection, then try again.")
				return
			}
			if (navigator.onLine === false || document.visibilityState === "hidden") {
				setPhase("waiting")
				setMessage(
					navigator.onLine === false
						? "You’re offline. We’ll try again when your connection returns."
						: "Reconnection is paused while this tab is in the background."
				)
				return
			}
			setPhase("connecting")
			const delay = Math.max(0, notBefore.current - Date.now())
			setMessage(
				delay > 0
					? "Waiting briefly before checking your connection again."
					: "Checking your connection. Your workspace will reopen automatically."
			)
			timer = window.setTimeout(() => void check(), delay)
		}

		async function check() {
			timer = undefined
			if (!active || finished || inFlight) return
			if (
				navigator.onLine === false ||
				document.visibilityState === "hidden" ||
				Date.now() < notBefore.current
			) {
				schedule()
				return
			}
			inFlight = true
			attempts++
			const requestController = new AbortController()
			controller = requestController
			requestTimeout = window.setTimeout(() => requestController.abort(), REQUEST_TIMEOUT_MS)
			try {
				const response = await fetch("/api/v1/auth/get-session?disableRefresh=true", {
					method: "GET",
					credentials: "include",
					cache: "no-store",
					redirect: "error",
					signal: requestController.signal,
				})
				if (!active) return
				if (requestController.signal.aborted) throw new Error("Session read paused")
				if (response.status === 401 || response.status === 403) {
					finished = true
					router.replace("/login")
					return
				}
				notBefore.current = Math.max(notBefore.current, Date.now() + retryDelay(response.headers))
				if (response.ok) {
					const session: unknown = await response.json()
					if (!active) return
					if (requestController.signal.aborted) throw new Error("Session read paused")
					if (session === null) {
						finished = true
						router.replace("/login")
						return
					}
					if (isSession(session)) {
						finished = true
						setPhase("verified")
						setMessage("Connection restored. Reopening your workspace…")
						router.refresh()
						return
					}
				}
			} catch {
				// An unavailable service or malformed response does not confirm a sign-out.
			} finally {
				if (requestTimeout !== undefined) window.clearTimeout(requestTimeout)
				requestTimeout = undefined
				controller = undefined
				inFlight = false
			}
			if (!active || finished) return
			notBefore.current = Math.max(notBefore.current, Date.now() + 1000 * attempts)
			schedule()
		}

		function onOnline() {
			if (active && !finished && !inFlight) setCycle(value => value + 1)
		}
		function onEnvironmentChange() {
			if (!active || finished) return
			if (navigator.onLine === false || document.visibilityState === "hidden") {
				clearTimer()
				controller?.abort()
				setPhase("waiting")
				setMessage(
					navigator.onLine === false
						? "You’re offline. We’ll try again when your connection returns."
						: "Reconnection is paused while this tab is in the background."
				)
				return
			}
			schedule()
		}
		window.addEventListener("online", onOnline)
		window.addEventListener("offline", onEnvironmentChange)
		document.addEventListener("visibilitychange", onEnvironmentChange)
		schedule()
		return () => {
			active = false
			clearTimer()
			if (requestTimeout !== undefined) window.clearTimeout(requestTimeout)
			controller?.abort()
			window.removeEventListener("online", onOnline)
			window.removeEventListener("offline", onEnvironmentChange)
			document.removeEventListener("visibilitychange", onEnvironmentChange)
		}
	}, [router, retryAfterMs, cycle])

	return (
		<main className="bg-background text-foreground flex min-h-svh items-center justify-center px-6 py-16">
			<div className="w-full max-w-md text-center">
				<div
					aria-hidden="true"
					className="bg-primary/10 mx-auto mb-5 grid size-12 place-items-center rounded-full"
				>
					<span
						className={`border-primary/25 border-t-primary size-6 rounded-full border-2 ${phase === "connecting" ? "animate-spin motion-reduce:animate-none" : ""}`}
					/>
				</div>
				<p className="text-primary mb-3 text-sm font-semibold">{PRODUCT_IDENTITY}</p>
				<h1 className="text-xl font-semibold">Reconnecting to your workspace…</h1>
				<p
					className="text-muted-foreground mt-3 text-sm leading-relaxed"
					role="status"
					aria-live="polite"
				>
					{message}
				</p>
				{phase === "failed" || phase === "verified" ? (
					<Button className="mt-6" onClick={() => setCycle(value => value + 1)}>
						Try again
					</Button>
				) : null}
			</div>
		</main>
	)
}
