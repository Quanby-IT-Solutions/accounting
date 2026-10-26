"use client"

// Adapted from React Bits Blur Text by David Haz. See LICENSE.md in this folder.
import { useRef, type RefObject } from "react"
import { motion, useInView, useReducedMotion } from "framer-motion"

import styles from "./react-bits.module.css"

type BlurTextProps = {
	text: string
	className?: string
	delay?: number
	direction?: "top" | "bottom"
	root?: RefObject<Element | null>
}

/** Word-by-word focus reveal; the server-rendered text stays fully readable. */
export function BlurText({
	text,
	className = "",
	delay = 65,
	direction = "bottom",
	root,
}: BlurTextProps) {
	const ref = useRef<HTMLSpanElement>(null)
	const inView = useInView(ref, { once: true, amount: 0.2, root })
	const reducedMotion = useReducedMotion()
	const pieces = text.split(/(\s+)/)
	let wordIndex = 0

	return (
		<span ref={ref} className={className}>
			<span className={styles.srOnly}>{text}</span>
			<span aria-hidden="true">
				{pieces.map((word, index) => {
					if (/^\s+$/.test(word)) return word
					const rank = wordIndex++
					return (
						<motion.span
							key={`${index}-${word}`}
							className={styles.blurWord}
							initial={false}
							animate={
								inView && !reducedMotion
									? {
											filter: ["blur(10px)", "blur(3px)", "blur(0px)"],
											opacity: [0.35, 0.9, 1],
											y: [direction === "bottom" ? 16 : -16, -1, 0],
										}
									: { filter: "blur(0px)", opacity: 1, y: 0 }
							}
							transition={{
								duration: reducedMotion ? 0 : 0.7,
								delay: inView && !reducedMotion ? (rank * delay) / 1000 : 0,
								times: [0, 0.55, 1],
								ease: [0.22, 1, 0.36, 1],
							}}
						>
							{word}
						</motion.span>
					)
				})}
			</span>
		</span>
	)
}
