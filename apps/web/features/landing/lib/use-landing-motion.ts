"use client"

import { useEffect, useState, type RefObject } from "react"

export const LANDING_SECTIONS = [
	{ id: "home", label: "Welcome" },
	{ id: "overview", label: "Overview" },
	{ id: "features", label: "Features" },
	{ id: "how-it-works", label: "How it works" },
	{ id: "faqs", label: "Questions" },
	{ id: "get-started", label: "Get started" },
	{ id: "contact", label: "Contact" },
] as const

export function useLandingMotion(
	scrollRef: RefObject<HTMLDivElement | null>,
	headerRef: RefObject<HTMLElement | null>
) {
	const [activeSection, setActiveSection] = useState<string>("home")

	useEffect(() => {
		const scroller = scrollRef.current
		const header = headerRef.current
		if (!scroller || !header) return

		const sections = Array.from(
			scroller.querySelectorAll<HTMLElement>(":scope > main > section, :scope > footer")
		)
		let frame = 0
		const updatePosition = () => {
			frame = 0
			const readingEdge = scroller.getBoundingClientRect().top + header.offsetHeight + 60
			let current = sections[0]?.id ?? "home"
			for (const section of sections) {
				if (section.getBoundingClientRect().top <= readingEdge) current = section.id
				else break
			}
			setActiveSection(previous => (previous === current ? previous : current))
		}
		const schedulePosition = () => {
			if (!frame) frame = requestAnimationFrame(updatePosition)
		}
		const updateHeaderSize = () => {
			scroller.style.setProperty("--landing-header-height", `${header.offsetHeight}px`)
			schedulePosition()
		}
		const resizeObserver = new ResizeObserver(updateHeaderSize)
		resizeObserver.observe(header)
		updateHeaderSize()
		scroller.addEventListener("scroll", schedulePosition, { passive: true })

		// Animate content inside each snap section; the section boxes never move.
		const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)")
		let revealObserver: IntersectionObserver | undefined
		if (!reducedMotion.matches) {
			scroller.dataset.motionReady = "true"
			revealObserver = new IntersectionObserver(
				entries => {
					for (const entry of entries) {
						if (!entry.isIntersecting) continue
						const section = entry.target as HTMLElement
						section.dataset.revealed = "true"
						revealObserver?.unobserve(entry.target)
					}
				},
				{ root: scroller, threshold: 0.06 }
			)
			for (const section of sections) revealObserver.observe(section)
		}

		return () => {
			cancelAnimationFrame(frame)
			resizeObserver.disconnect()
			revealObserver?.disconnect()
			scroller.removeEventListener("scroll", schedulePosition)
			delete scroller.dataset.motionReady
		}
	}, [scrollRef, headerRef])

	return activeSection
}
