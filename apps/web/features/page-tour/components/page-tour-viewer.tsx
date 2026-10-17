"use client"

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"

import { Button } from "@/core/components/ui/button"
import type { PageTourDefinition, TourTarget } from "@/features/page-tour/lib/tour-types"

import styles from "./page-tour-viewer.module.css"

type Highlight = { top: number; left: number; width: number; height: number }
type Placement = {
	stepId: string
	highlight: Highlight | null
	left: number
	top: number
}

function normalized(value: string) {
	return value.replace(/\s+/g, " ").trim().toLocaleLowerCase()
}

function isVisible(element: Element): element is HTMLElement {
	if (!(element instanceof HTMLElement) || element.closest("[data-page-tour-root]")) {
		return false
	}
	if (element.closest('[hidden], [aria-hidden="true"]')) return false
	const style = window.getComputedStyle(element)
	const rect = element.getBoundingClientRect()
	return (
		style.display !== "none" &&
		style.visibility !== "hidden" &&
		style.visibility !== "collapse" &&
		style.opacity !== "0" &&
		rect.width > 0 &&
		rect.height > 0
	)
}

function accessibleName(element: HTMLElement) {
	const labelledBy = element.getAttribute("aria-labelledby")
	if (labelledBy) {
		const label = labelledBy
			.split(/\s+/)
			.map(id => document.getElementById(id)?.textContent ?? "")
			.join(" ")
		if (label.trim()) return normalized(label)
	}
	const ariaLabel = element.getAttribute("aria-label")
	if (ariaLabel) return normalized(ariaLabel)
	if (
		element instanceof HTMLInputElement ||
		element instanceof HTMLSelectElement ||
		element instanceof HTMLTextAreaElement
	) {
		const label = Array.from(element.labels ?? [])
			.map(item => item.textContent ?? "")
			.join(" ")
		if (label.trim()) return normalized(label)
		if (element instanceof HTMLInputElement && ["button", "submit"].includes(element.type)) {
			return normalized(element.value)
		}
		return normalized(element.getAttribute("placeholder") ?? element.title)
	}
	return normalized(element.textContent?.trim() || element.title)
}

function visibleElements(scope: ParentNode, selector: string) {
	return Array.from(scope.querySelectorAll(selector)).filter(isVisible)
}

function namedElement(scope: ParentNode, selector: string, name: string, preferInnermost = false) {
	const candidates = visibleElements(scope, selector)
	const desired = normalized(name)
	const mostSpecific = (matches: HTMLElement[]) =>
		preferInnermost
			? matches.filter(
					element => !matches.some(other => other !== element && element.contains(other))
				)
			: matches
	const exact = mostSpecific(candidates.filter(element => accessibleName(element) === desired))
	if (exact.length === 1) return exact[0] ?? null
	// An ambiguous name must never spotlight an unrelated action.
	if (exact.length > 1 || !desired) return null
	const partial = mostSpecific(
		candidates.filter(element => accessibleName(element).includes(desired))
	)
	return partial.length === 1 ? (partial[0] ?? null) : null
}

function pageScope() {
	return (
		document.querySelector('[data-page-enter-scope="module"]') ??
		document.querySelector("main") ??
		document.body
	)
}

function resolveTarget(target: TourTarget | undefined) {
	if (!target) return null
	const scope = pageScope()
	switch (target.kind) {
		case "heading":
			return target.name
				? namedElement(
						scope,
						"h1, h2, h3, h4, h5, h6, [role=heading], [data-slot=card-title]",
						target.name,
						true
					)
				: (visibleElements(scope, "h1, [role=heading][aria-level='1']")[0] ?? null)
		case "button":
			return namedElement(
				scope,
				"button, [role=button], input[type=submit], input[type=button]",
				target.name
			)
		case "link":
			return namedElement(scope, "a[href], [role=link]", target.name)
		case "field":
			return namedElement(
				scope,
				"input:not([type=hidden]), select, textarea, [role=combobox]",
				target.name
			)
		case "selector":
			try {
				return visibleElements(scope, target.selector)[0] ?? null
			} catch {
				return null
			}
		case "records":
			return (
				visibleElements(scope, "[data-record-table-viewport], [data-slot=table-container]")[0] ??
				visibleElements(scope, "table, [role=table]")[0] ??
				null
			)
		case "tabs":
			return visibleElements(scope, "[role=tablist]")[0] ?? null
		case "filters":
			return (
				visibleElements(scope, '[data-tour="filters"], [role=search], input[type=search]')[0] ??
				namedElement(scope, "input:not([type=hidden])", "search") ??
				namedElement(scope, "button, [role=button]", "filter")
			)
		case "content":
			return visibleElements(scope, ".psms-module-surface")[0] ?? (isVisible(scope) ? scope : null)
		case "navigation":
			return (
				visibleElements(
					document,
					'[data-slot="sidebar-inner"], aside, [aria-label="Main navigation"]'
				)[0] ?? null
			)
		case "connection":
			return namedElement(document, "button, [role=button]", "Connection and offline mode")
	}
}

function headerBottom() {
	return Math.max(
		0,
		...visibleElements(document, "header").map(element => {
			const rect = element.getBoundingClientRect()
			return rect.top <= 1 && rect.bottom < window.innerHeight / 2 ? rect.bottom : 0
		})
	)
}

function highlightedRect(element: HTMLElement | null): Highlight | null {
	if (!element || !isVisible(element)) return null
	const rect = element.getBoundingClientRect()
	const top = Math.max(6, rect.top - 6)
	const left = Math.max(6, rect.left - 6)
	const right = Math.min(document.documentElement.clientWidth - 6, rect.right + 6)
	const bottom = Math.min(window.innerHeight - 6, rect.bottom + 6)
	if (right <= left || bottom <= top) return null
	return { top, left, width: right - left, height: bottom - top }
}

function positionCard(highlight: Highlight | null, card: HTMLElement | null) {
	const viewportWidth = document.documentElement.clientWidth
	const viewportHeight = window.innerHeight
	const margin = viewportWidth < 768 ? 12 : 20
	const width = Math.min(408, viewportWidth - margin * 2)
	const height = card?.getBoundingClientRect().height ?? 380
	const clampLeft = (left: number) =>
		Math.max(margin, Math.min(left, viewportWidth - width - margin))
	const clampTop = (top: number) =>
		Math.max(margin, Math.min(top, viewportHeight - height - margin))
	if (viewportWidth < 768) {
		return { left: margin, top: clampTop(viewportHeight - height - margin) }
	}
	if (!highlight) {
		return {
			left: clampLeft((viewportWidth - width) / 2),
			top: clampTop((viewportHeight - height) / 2),
		}
	}
	const gap = 18
	const right = highlight.left + highlight.width
	const bottom = highlight.top + highlight.height
	if (right + gap + width <= viewportWidth - margin) {
		return { left: right + gap, top: clampTop(highlight.top) }
	}
	if (highlight.left - gap - width >= margin) {
		return { left: highlight.left - gap - width, top: clampTop(highlight.top) }
	}
	if (bottom + gap + height <= viewportHeight - margin) {
		return { left: clampLeft(highlight.left), top: bottom + gap }
	}
	if (highlight.top - gap - height >= Math.max(margin, headerBottom() + 12)) {
		return { left: clampLeft(highlight.left), top: highlight.top - gap - height }
	}
	return { left: clampLeft(right - width), top: clampTop(viewportHeight - height - margin) }
}

export function PageTourViewer({
	tour,
	onClose,
	initialStep = 0,
	onProgress,
	onComplete,
}: {
	tour: PageTourDefinition
	onClose: () => void
	initialStep?: number
	onProgress?: (step: number) => void
	onComplete?: () => void
}) {
	const [portal, setPortal] = useState<HTMLDivElement | null>(null)
	const [index, setIndex] = useState(() =>
		Math.max(0, Math.min(initialStep, Math.max(0, tour.steps.length - 1)))
	)
	const [placement, setPlacement] = useState<Placement | null>(null)
	const cardRef = useRef<HTMLElement>(null)
	const headingRef = useRef<HTMLHeadingElement>(null)
	const scrollPositions = useRef(new Map<Element, { top: number; left: number }>())
	const callbacks = useRef({ onClose, onProgress, onComplete })
	const maskId = useId()
	const titleId = useId()
	const descriptionId = useId()
	const step = tour.steps[index]
	const hasSteps = tour.steps.length > 0
	const lastStep = index === tour.steps.length - 1
	const currentPlacement = placement?.stepId === step?.id ? placement : null
	const placementReady = currentPlacement !== null

	useLayoutEffect(() => {
		callbacks.current = { onClose, onProgress, onComplete }
	}, [onClose, onProgress, onComplete])

	useEffect(() => {
		if (!hasSteps) {
			callbacks.current.onClose()
			return
		}
		const previouslyFocused = document.activeElement
		const pathname = window.location.pathname
		const initialScroll = { top: window.scrollY, left: window.scrollX }
		const previousOverflow = document.body.style.overflow
		const host = document.createElement("div")
		host.setAttribute("data-page-tour-root", "")
		document.body.appendChild(host)
		const inertElements = new Map<HTMLElement, boolean>()
		const makeBackgroundInert = () => {
			for (const child of Array.from(document.body.children)) {
				if (!(child instanceof HTMLElement) || child === host) continue
				if (!inertElements.has(child)) inertElements.set(child, child.inert)
				child.inert = true
			}
		}
		makeBackgroundInert()
		const bodyObserver = new MutationObserver(makeBackgroundInert)
		bodyObserver.observe(document.body, { childList: true })
		document.body.style.overflow = "hidden"
		setPortal(host)
		const savedScrollPositions = scrollPositions.current
		return () => {
			bodyObserver.disconnect()
			for (const [element, wasInert] of inertElements) element.inert = wasInert
			document.body.style.overflow = previousOverflow
			host.remove()
			if (window.location.pathname === pathname) {
				for (const [element, position] of savedScrollPositions) {
					if (element.isConnected) {
						element.scrollTop = position.top
						element.scrollLeft = position.left
					}
				}
				window.scrollTo({ ...initialScroll, behavior: "instant" })
				if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) {
					previouslyFocused.focus({ preventScroll: true })
				}
			}
		}
	}, [hasSteps])

	useLayoutEffect(() => {
		if (!portal || !step) return
		let frame = 0
		let target: HTMLElement | null = null
		const resizeObserver = new ResizeObserver(() => scheduleMeasure())
		const measure = () => {
			const nextTarget = resolveTarget(step.target)
			if (nextTarget !== target) {
				if (target) resizeObserver.unobserve(target)
				target = nextTarget
				if (target) {
					resizeObserver.observe(target)
					let parent: HTMLElement | null = target.parentElement
					while (parent) {
						if (!scrollPositions.current.has(parent)) {
							scrollPositions.current.set(parent, {
								top: parent.scrollTop,
								left: parent.scrollLeft,
							})
						}
						parent = parent.parentElement
					}
					const rect = target.getBoundingClientRect()
					const safeTop = headerBottom() + 20
					if (rect.top < safeTop || rect.bottom > window.innerHeight - 20) {
						target.scrollIntoView({
							block: rect.height > window.innerHeight - safeTop - 40 ? "start" : "center",
							inline: "nearest",
							behavior: "instant",
						})
						const nextRect = target.getBoundingClientRect()
						if (nextRect.top < safeTop) {
							// Keep a scrolled target below the fixed workspace header.
							let scrollParent = target.parentElement
							while (scrollParent && scrollParent.scrollHeight <= scrollParent.clientHeight) {
								scrollParent = scrollParent.parentElement
							}
							if (scrollParent) scrollParent.scrollTop -= safeTop - nextRect.top
						}
					}
				}
			}
			const highlight = highlightedRect(target)
			const position = positionCard(highlight, cardRef.current)
			setPlacement(previous => {
				const next = { stepId: step.id, highlight, ...position }
				return JSON.stringify(previous) === JSON.stringify(next) ? previous : next
			})
		}
		const scheduleMeasure = () => {
			cancelAnimationFrame(frame)
			frame = requestAnimationFrame(measure)
		}
		if (cardRef.current) resizeObserver.observe(cardRef.current)
		const scope = pageScope()
		resizeObserver.observe(scope)
		const mutationObserver = new MutationObserver(scheduleMeasure)
		mutationObserver.observe(scope, { childList: true, subtree: true })
		window.addEventListener("resize", scheduleMeasure)
		window.addEventListener("scroll", scheduleMeasure, true)
		window.visualViewport?.addEventListener("resize", scheduleMeasure)
		measure()
		return () => {
			cancelAnimationFrame(frame)
			resizeObserver.disconnect()
			mutationObserver.disconnect()
			window.removeEventListener("resize", scheduleMeasure)
			window.removeEventListener("scroll", scheduleMeasure, true)
			window.visualViewport?.removeEventListener("resize", scheduleMeasure)
		}
	}, [portal, step, index])

	useEffect(() => {
		if (portal) callbacks.current.onProgress?.(index)
	}, [portal, index])

	useLayoutEffect(() => {
		if (placementReady) headingRef.current?.focus({ preventScroll: true })
	}, [placementReady, step?.id])

	const move = useCallback(
		(direction: number) =>
			setIndex(current => Math.max(0, Math.min(current + direction, tour.steps.length - 1))),
		[tour.steps.length]
	)

	useEffect(() => {
		if (!portal) return
		const handleKeys = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				event.preventDefault()
				event.stopPropagation()
				callbacks.current.onClose()
			} else if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
				event.preventDefault()
				event.stopPropagation()
				move(event.key === "ArrowRight" ? 1 : -1)
			} else if (event.key === "Tab" && cardRef.current) {
				const buttons = Array.from(
					cardRef.current.querySelectorAll<HTMLElement>(
						'button:not([disabled]), [href], [tabindex="0"]'
					)
				).filter(element => window.getComputedStyle(element).visibility !== "hidden")
				const first = buttons[0]
				const last = buttons.at(-1)
				if (
					event.shiftKey &&
					(document.activeElement === first || document.activeElement === headingRef.current)
				) {
					event.preventDefault()
					last?.focus()
				} else if (!event.shiftKey && document.activeElement === last) {
					event.preventDefault()
					first?.focus()
				}
			}
		}
		const keepFocusInside = (event: FocusEvent) => {
			if (event.target instanceof Node && !cardRef.current?.contains(event.target)) {
				headingRef.current?.focus({ preventScroll: true })
			}
		}
		document.addEventListener("keydown", handleKeys, true)
		document.addEventListener("focusin", keepFocusInside, true)
		return () => {
			document.removeEventListener("keydown", handleKeys, true)
			document.removeEventListener("focusin", keepFocusInside, true)
		}
	}, [portal, move])

	if (!portal || !step) return null
	const highlight = currentPlacement?.highlight

	return createPortal(
		<div className={styles.viewport}>
			<svg className={styles.shade} aria-hidden="true" width="100%" height="100%">
				<defs>
					<mask id={maskId}>
						<rect width="100%" height="100%" fill="white" />
						{highlight ? (
							<rect
								x={highlight.left}
								y={highlight.top}
								width={highlight.width}
								height={highlight.height}
								rx="10"
								fill="black"
							/>
						) : null}
					</mask>
				</defs>
				<rect
					width="100%"
					height="100%"
					fill="#071426"
					fillOpacity="0.58"
					mask={`url(#${maskId})`}
				/>
			</svg>
			{highlight ? <div className={styles.spotlight} style={highlight} aria-hidden="true" /> : null}
			<section
				ref={cardRef}
				role="dialog"
				aria-modal="true"
				aria-labelledby={titleId}
				aria-describedby={descriptionId}
				data-page-tour-dialog=""
				className={`${styles.card} bg-popover text-popover-foreground border-border`}
				style={{
					left: currentPlacement?.left,
					top: currentPlacement?.top,
					visibility: currentPlacement ? "visible" : "hidden",
				}}
			>
				<div className="flex shrink-0 items-center justify-between gap-3 px-5 pt-4">
					<p className="text-muted-foreground truncate text-xs font-medium">{tour.title}</p>
					<Button
						variant="ghost"
						size="icon-sm"
						onClick={onClose}
						aria-label="Close tour"
						className="-mr-1 shrink-0"
					>
						<svg
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							strokeWidth="1.75"
							aria-hidden="true"
						>
							<path d="m6 6 12 12M6 18 18 6" />
						</svg>
					</Button>
				</div>
				<div className={styles.content}>
					<div key={step.id} className={styles.stepContent}>
						<p
							className="text-muted-foreground mb-2 text-xs font-semibold"
							aria-live="polite"
							aria-atomic="true"
						>
							Step {index + 1} of {tour.steps.length}
						</p>
						<h2
							ref={headingRef}
							id={titleId}
							tabIndex={-1}
							className="text-xl leading-tight font-semibold tracking-tight outline-none"
						>
							{step.title}
						</h2>
						<div
							id={descriptionId}
							className="text-muted-foreground mt-3 space-y-3 text-sm leading-relaxed"
						>
							{step.content.split(/\n\s*\n/).map((paragraph, paragraphIndex) => (
								<p key={paragraphIndex}>{paragraph}</p>
							))}
							{step.bullets?.length ? (
								<ul className="marker:text-primary/60 list-disc space-y-2 pl-4">
									{step.bullets.map(bullet => (
										<li key={bullet} className="pl-0.5">
											{bullet}
										</li>
									))}
								</ul>
							) : null}
						</div>
					</div>
				</div>
				<div className="border-border shrink-0 border-t px-5 py-4">
					<div
						role="progressbar"
						aria-label="Tour progress"
						aria-valuemin={0}
						aria-valuemax={tour.steps.length}
						aria-valuenow={index + 1}
						className="bg-muted mb-4 h-1 overflow-hidden rounded-full"
					>
						<div
							className={`${styles.progress} bg-primary h-full rounded-full`}
							style={{ width: `${((index + 1) / tour.steps.length) * 100}%` }}
						/>
					</div>
					<div className="flex items-center justify-between gap-3">
						<Button variant="outline" disabled={index === 0} onClick={() => move(-1)}>
							Back
						</Button>
						<Button
							variant="ghost"
							disabled={index === 0}
							onClick={() => setIndex(0)}
							aria-label="Restart tour"
							className="text-muted-foreground text-xs"
						>
							Restart
						</Button>
						<Button
							onClick={() => {
								if (lastStep) {
									callbacks.current.onComplete?.()
									callbacks.current.onClose()
								} else move(1)
							}}
						>
							{lastStep ? "Finish tour" : "Next"}
							<svg
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								strokeWidth="1.75"
								aria-hidden="true"
							>
								<path d="m9 5 7 7-7 7" />
							</svg>
						</Button>
					</div>
				</div>
			</section>
		</div>,
		portal
	)
}
