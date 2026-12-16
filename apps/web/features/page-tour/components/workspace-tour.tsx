"use client"

import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties } from "react"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"

import { Button } from "@/core/components/ui/button"

import styles from "./workspace-tour.module.css"

export interface TourStep {
	title: string
	body: string
	/** The part of the page to point at. The first visible match wins. */
	targets: string[]
}

const GAP = 12
const PADDING = 6

function findTarget(targets: string[]) {
	for (const selector of targets)
		for (const element of document.querySelectorAll<HTMLElement>(selector)) {
			const rect = element.getBoundingClientRect()
			if (rect.width > 0 && rect.height > 0) return element
		}
	return null
}

const clamp = (value: number, low: number, high: number) =>
	Math.max(low, Math.min(value, Math.max(low, high)))

export function WorkspaceTour({ steps, onClose }: { steps: TourStep[]; onClose: () => void }) {
	const [index, setIndex] = useState(0)
	const [spotlight, setSpotlight] = useState<CSSProperties | null>(null)
	const [position, setPosition] = useState<CSSProperties>({ visibility: "hidden" })
	const card = useRef<HTMLDivElement>(null)
	const nextButton = useRef<HTMLButtonElement>(null)
	const step = steps[index]!
	const isLast = index === steps.length - 1

	const place = useCallback(() => {
		if (!card.current) return
		const { offsetWidth: width, offsetHeight: height } = card.current
		const maxLeft = window.innerWidth - width - GAP
		const maxTop = window.innerHeight - height - GAP
		const target = findTarget(step.targets)
		if (!target) {
			setSpotlight(null)
			setPosition({ left: maxLeft / 2, top: maxTop / 2 })
			return
		}
		const rect = target.getBoundingClientRect()
		setSpotlight({
			left: rect.left - PADDING,
			top: rect.top - PADDING,
			width: rect.width + PADDING * 2,
			height: rect.height + PADDING * 2,
		})
		const beside = rect.right + PADDING + GAP
		if (beside <= maxLeft) {
			setPosition({ left: beside, top: clamp(rect.top - PADDING, GAP, maxTop) })
			return
		}
		const below = rect.bottom + PADDING + GAP
		setPosition({
			left: clamp(rect.right - width, GAP, maxLeft),
			top: below <= maxTop ? below : clamp(rect.top - PADDING - GAP - height, GAP, maxTop),
		})
	}, [step])

	useLayoutEffect(() => {
		findTarget(step.targets)?.scrollIntoView({ block: "nearest" })
		place()
		window.addEventListener("resize", place)
		window.addEventListener("scroll", place, true)
		// The sidebar and header can still be settling when the tour opens.
		const observer = new ResizeObserver(place)
		observer.observe(document.body)
		if (card.current) observer.observe(card.current)
		return () => {
			window.removeEventListener("resize", place)
			window.removeEventListener("scroll", place, true)
			observer.disconnect()
		}
	}, [place, step])

	return (
		<DialogPrimitive.Root open disablePointerDismissal onOpenChange={open => !open && onClose()}>
			<DialogPrimitive.Portal>
				<DialogPrimitive.Backdrop className={spotlight ? styles.blocker : styles.backdrop} />
				{spotlight ? (
					<div className={styles.spotlight} style={spotlight} aria-hidden="true" />
				) : null}
				<DialogPrimitive.Popup
					ref={card}
					className={styles.card}
					style={position}
					initialFocus={nextButton}
				>
					<div aria-live="polite">
						<p className={styles.count}>
							{index + 1} of {steps.length}
						</p>
						<DialogPrimitive.Title className={styles.title}>{step.title}</DialogPrimitive.Title>
						<DialogPrimitive.Description className={styles.body}>
							{step.body}
						</DialogPrimitive.Description>
					</div>
					<div className={styles.actions}>
						{isLast ? null : (
							<Button type="button" variant="ghost" onClick={onClose}>
								Skip tour
							</Button>
						)}
						<div className={styles.steps}>
							{index ? (
								<Button type="button" variant="outline" onClick={() => setIndex(index - 1)}>
									Back
								</Button>
							) : null}
							<Button
								ref={nextButton}
								type="button"
								onClick={() => (isLast ? onClose() : setIndex(index + 1))}
							>
								{isLast ? "Finish" : "Next"}
							</Button>
						</div>
					</div>
				</DialogPrimitive.Popup>
			</DialogPrimitive.Portal>
		</DialogPrimitive.Root>
	)
}
