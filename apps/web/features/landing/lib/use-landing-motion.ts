"use client"

import { useEffect, useState, type RefObject } from "react"

export const LANDING_SECTIONS = [
	{ id: "home", label: "Welcome" },
	{ id: "overview", label: "Platform" },
	{ id: "how-it-works", label: "How it works" },
	{ id: "features", label: "Capabilities" },
	{ id: "bir-preparation", label: "BIR preparation" },
	{ id: "who-its-for", label: "Who it serves" },
	{ id: "team-access", label: "Team access" },
	{ id: "product-in-practice", label: "Product in practice" },
	{ id: "pricing", label: "Pricing" },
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

		const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)")
		const revealTargets = new Set<HTMLElement>()
		const revealDelays = new Map<HTMLElement, number>()
		let revealObserver: IntersectionObserver | null = null
		let observedHeaderHeight = -1
		let frame = 0
		const updatePosition = () => {
			frame = 0
			const sections = Array.from(
				scroller.querySelectorAll<HTMLElement>(":scope > main > section, :scope > footer")
			)
			const readingEdge = scroller.getBoundingClientRect().top + header.offsetHeight + 32
			let current = sections[0]?.id ?? "home"
			for (const section of sections) {
				// Anchor scrolling rounds to whole pixels while layout positions can be fractional.
				if (section.getBoundingClientRect().top <= readingEdge + 2) current = section.id
				else break
			}
			setActiveSection(previous => (previous === current ? previous : current))
		}
		const schedulePosition = () => {
			if (!frame) frame = requestAnimationFrame(updatePosition)
		}
		const updateReveals: IntersectionObserverCallback = entries => {
			const entering: IntersectionObserverEntry[] = []
			for (const entry of entries) {
				const element = entry.target as HTMLElement
				if (element.contains(document.activeElement)) {
					element.dataset.revealed = "true"
					continue
				}

				const height = entry.boundingClientRect.height
				const visibleHeight = entry.isIntersecting ? entry.intersectionRect.height : 0
				// Pixel caps let a tall document enter without requiring most of its page to fit.
				const enterAt = Math.min(56, height * 0.16)
				const exitAt = Math.min(24, height * 0.06)
				if (entry.isIntersecting && visibleHeight >= enterAt) {
					if (element.dataset.revealed !== "true") entering.push(entry)
				} else if (!entry.isIntersecting || visibleHeight <= exitAt) {
					const above = entry.boundingClientRect.top < (entry.rootBounds?.top ?? 0)
					element.style.setProperty("--reveal-offset", above ? "-10px" : "10px")
					element.dataset.revealed = "false"
				}
			}

			entering.forEach(entry => {
				const element = entry.target as HTMLElement
				const above = entry.boundingClientRect.top < (entry.rootBounds?.top ?? 0)
				element.style.setProperty("--reveal-delay", `${revealDelays.get(element) ?? 0}ms`)
				element.style.setProperty("--reveal-offset", above ? "-12px" : "12px")
				element.dataset.revealed = "true"
			})
		}

		const configureMotion = () => {
			if (reducedMotion.matches) {
				delete scroller.dataset.motionReady
				revealObserver?.disconnect()
				revealObserver = null
				return
			}

			const headerHeight = header.offsetHeight
			const rebuildObserver = !revealObserver || observedHeaderHeight !== headerHeight
			if (rebuildObserver) {
				revealObserver?.disconnect()
				revealObserver = new IntersectionObserver(updateReveals, {
					root: scroller,
					rootMargin: `-${headerHeight + 8}px 0px -24px 0px`,
					threshold: [0, 0.01, 0.03, 0.06, 0.1, 0.16, 0.25, 0.5, 0.75, 1],
				})
				observedHeaderHeight = headerHeight
			}
			for (const element of revealTargets) {
				if (scroller.contains(element) && element.hasAttribute("data-landing-reveal")) continue
				revealObserver?.unobserve(element)
				revealTargets.delete(element)
				revealDelays.delete(element)
			}
			const groups = new Map<Element, HTMLElement[]>()
			for (const element of scroller.querySelectorAll<HTMLElement>("[data-landing-reveal]")) {
				const section = element.closest("section, footer") ?? scroller
				const group = groups.get(section) ?? []
				group.push(element)
				groups.set(section, group)
				if (!revealTargets.has(element) || rebuildObserver) {
					if (!element.dataset.revealed) element.dataset.revealed = "false"
					revealTargets.add(element)
					revealObserver?.observe(element)
				}
			}
			// Restart the cascade in each section; keep even long lists within a subtle 180ms window.
			for (const group of groups.values()) {
				const step = Math.min(60, 180 / Math.max(1, group.length - 1))
				group.forEach((element, index) => revealDelays.set(element, Math.round(index * step)))
			}
			scroller.dataset.motionReady = "true"
		}
		const showFocusedContent = (event: FocusEvent) => {
			const element = (event.target as HTMLElement).closest<HTMLElement>("[data-landing-reveal]")
			if (!element) return
			element.style.setProperty("--reveal-delay", "0ms")
			element.dataset.revealed = "true"
		}
		const resizeObserver = new ResizeObserver(() => {
			scroller.style.setProperty("--landing-header-height", `${header.offsetHeight}px`)
			configureMotion()
			schedulePosition()
		})
		resizeObserver.observe(header)
		scroller.addEventListener("scroll", schedulePosition, { passive: true })
		scroller.addEventListener("focusin", showFocusedContent)
		schedulePosition()
		configureMotion()
		reducedMotion.addEventListener("change", configureMotion)
		// Resolve current section nodes when content is replaced or a preview mounts.
		const contentObserver = new MutationObserver(() => {
			configureMotion()
			schedulePosition()
		})
		contentObserver.observe(scroller, { childList: true, subtree: true })

		return () => {
			cancelAnimationFrame(frame)
			resizeObserver.disconnect()
			revealObserver?.disconnect()
			contentObserver.disconnect()
			reducedMotion.removeEventListener("change", configureMotion)
			scroller.removeEventListener("scroll", schedulePosition)
			scroller.removeEventListener("focusin", showFocusedContent)
			delete scroller.dataset.motionReady
			for (const element of revealTargets) {
				delete element.dataset.revealed
				element.style.removeProperty("--reveal-delay")
				element.style.removeProperty("--reveal-offset")
			}
		}
	}, [scrollRef, headerRef])

	return activeSection
}
