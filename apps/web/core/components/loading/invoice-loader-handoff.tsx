"use client"

import { useEffect } from "react"

const LOADER_ART = ".invoice-loading-screen .invoice-logo-artwork"
const SIDEBAR_ART = '[data-invoice-loader-target] [data-slot="brand-copy"] img'
const LOADER_VIEWBOX_WIDTH = 248
const BRAND_VIEWBOX_WIDTH = 226
const FLIGHT_DURATION_MS = 460

function visibleElement<T extends HTMLElement>(selector: string) {
	return Array.from(document.querySelectorAll<T>(selector)).find(element =>
		element.checkVisibility({ visibilityProperty: true })
	)
}

function flyToSidebar(start: DOMRect, target: HTMLImageElement) {
	const end = target.getBoundingClientRect()
	if (!end.width || !end.height || end.right <= 0 || end.left >= window.innerWidth) return

	// The animated SVG pads the same wordmark in a wider view box.
	const fromWidth = (start.width * BRAND_VIEWBOX_WIDTH) / LOADER_VIEWBOX_WIDTH
	const fromHeight = (fromWidth * end.height) / end.width
	const fromLeft = start.left + (start.width - fromWidth) / 2
	const fromTop = start.top + (start.height - fromHeight) / 2

	const logo = document.createElement("img")
	logo.src = target.currentSrc || target.src
	logo.alt = ""
	logo.setAttribute("aria-hidden", "true")
	Object.assign(logo.style, {
		position: "fixed",
		left: `${fromLeft}px`,
		top: `${fromTop}px`,
		width: `${fromWidth}px`,
		height: `${fromHeight}px`,
		transformOrigin: "top left",
		maxWidth: "none",
		pointerEvents: "none",
		zIndex: "10001",
	})
	document.body.append(logo)

	const flight = logo.animate(
		[
			{ transform: "translate(0, 0) scale(1)" },
			{
				transform: `translate(${end.left - fromLeft}px, ${end.top - fromTop}px) scale(${end.width / fromWidth})`,
			},
		],
		{ duration: FLIGHT_DURATION_MS, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" }
	)
	const reveal = target.animate([{ opacity: 0 }, { opacity: 0, offset: 0.92 }, { opacity: 1 }], {
		duration: FLIGHT_DURATION_MS,
	})
	const cleanup = () => {
		flight.cancel()
		reveal.cancel()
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
