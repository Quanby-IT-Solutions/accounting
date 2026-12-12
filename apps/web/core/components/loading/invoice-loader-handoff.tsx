"use client"

import { useEffect } from "react"

const LOADER_ART = ".invoice-loading-screen .invoice-logo-artwork"
const SIDEBAR_ART = '[data-invoice-loader-target] [data-slot="qaccounting-brand"] img'
const ICON_VIEWBOX_WIDTH = 90.84
const WORDMARK_VIEWBOX_WIDTH = 225.935
const WORDMARK_ICON_SCALE = 0.49746
const ARTWORK_INSET = 10
const FLIGHT_DURATION_MS = 420

function visibleElement<T extends HTMLElement>(selector: string) {
	return Array.from(document.querySelectorAll<T>(selector)).find(element =>
		element.checkVisibility({ visibilityProperty: true })
	)
}

function flyToSidebar(start: DOMRect, target: HTMLImageElement) {
	const end = target.getBoundingClientRect()
	if (!end.width || !end.height || end.right <= 0 || end.left >= window.innerWidth) return

	// Expanded sidebar artwork uses the same icon at the start of its wordmark.
	const wordmark = target.closest('[data-slot="brand-copy"]')
	const wordmarkScale = end.width / WORDMARK_VIEWBOX_WIDTH
	const iconWidth = wordmark ? ICON_VIEWBOX_WIDTH * WORDMARK_ICON_SCALE * wordmarkScale : end.width
	const inset = wordmark ? ARTWORK_INSET * wordmarkScale * (1 - WORDMARK_ICON_SCALE) : 0
	const background = document.createElement("div")
	background.className = "invoice-loading-screen pointer-events-none"
	background.setAttribute("aria-hidden", "true")

	const logo = document.createElement("img")
	logo.src = (target.currentSrc || target.src).includes("-reversed.svg")
		? "/brand/invoices-ph-icon-reversed.svg"
		: "/brand/invoices-ph-icon-full.svg"
	logo.alt = ""
	logo.setAttribute("aria-hidden", "true")
	Object.assign(logo.style, {
		position: "fixed",
		left: `${start.left}px`,
		top: `${start.top}px`,
		width: `${start.width}px`,
		height: `${start.height}px`,
		transformOrigin: "top left",
		maxWidth: "none",
		pointerEvents: "none",
		zIndex: "10001",
	})
	document.body.append(background, logo)

	const ease = "cubic-bezier(0.22, 1, 0.36, 1)"
	const fade = background.animate([{ opacity: 1 }, { opacity: 0 }], {
		duration: 220,
		easing: ease,
		fill: "forwards",
	})
	const flight = logo.animate(
		[
			{ transform: "translate(0, 0) scale(1)", opacity: 1 },
			{ opacity: 1, offset: 0.75 },
			{
				transform: `translate(${end.left + inset - start.left}px, ${end.top + inset - start.top}px) scale(${iconWidth / start.width})`,
				opacity: 0,
			},
		],
		{ duration: FLIGHT_DURATION_MS, easing: ease, fill: "forwards" }
	)
	const reveal = target.animate([{ opacity: 0 }, { opacity: 0, offset: 0.75 }, { opacity: 1 }], {
		duration: FLIGHT_DURATION_MS,
	})
	const cleanup = () => {
		fade.cancel()
		flight.cancel()
		reveal.cancel()
		background.remove()
		logo.remove()
	}
	flight.addEventListener("finish", cleanup, { once: true })
	return cleanup
}

/** Observe the streamed fallback and the client loader without delaying either. */
export function InvoiceLoaderHandoff() {
	useEffect(() => {
		const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)")
		let source: DOMRect | undefined
		let frame: number | undefined
		let stopFlight: (() => void) | undefined

		function update() {
			frame = undefined
			const visibleLoader = visibleElement(LOADER_ART)
			if (visibleLoader) {
				stopFlight?.()
				stopFlight = undefined
				source = visibleLoader.getBoundingClientRect()
				return
			}
			if (!source) return
			const start = source
			source = undefined
			if (reducedMotion.matches || document.hidden) return
			const target = visibleElement<HTMLImageElement>(SIDEBAR_ART)
			if (target) stopFlight = flyToSidebar(start, target)
		}

		function scheduleUpdate() {
			if (frame === undefined) frame = window.requestAnimationFrame(update)
		}
		function handleResize() {
			stopFlight?.()
			scheduleUpdate()
		}
		function handleMotionChange() {
			if (reducedMotion.matches) stopFlight?.()
		}

		const observer = new MutationObserver(scheduleUpdate)
		observer.observe(document.body, { subtree: true, childList: true, attributeFilter: ["hidden"] })
		window.addEventListener("resize", handleResize)
		reducedMotion.addEventListener("change", handleMotionChange)
		update()
		return () => {
			observer.disconnect()
			if (frame !== undefined) window.cancelAnimationFrame(frame)
			window.removeEventListener("resize", handleResize)
			reducedMotion.removeEventListener("change", handleMotionChange)
			stopFlight?.()
		}
	}, [])

	return null
}
