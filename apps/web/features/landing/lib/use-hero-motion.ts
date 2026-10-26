"use client"

import { useEffect } from "react"
import { stagger, useAnimate, useReducedMotion } from "framer-motion"

/** A restrained, finite entrance; server-rendered content is readable before hydration. */
export function useHeroMotion() {
	const [scope, animate] = useAnimate<HTMLElement>()
	const reducedMotion = useReducedMotion()

	useEffect(() => {
		const elements = scope.current?.querySelectorAll<HTMLElement>("[data-hero-enter]")
		if (!elements?.length) return
		const reduce = reducedMotion || window.matchMedia("(prefers-reduced-motion: reduce)").matches
		const controls = animate(
			Array.from(elements),
			reduce ? { opacity: 1, y: 0 } : { opacity: [0, 1], y: [10, 0] },
			{ duration: reduce ? 0 : 0.65, delay: reduce ? 0 : stagger(0.08), ease: [0.22, 1, 0.36, 1] }
		)
		return () => controls.stop()
	}, [animate, reducedMotion, scope])

	return { scope }
}
