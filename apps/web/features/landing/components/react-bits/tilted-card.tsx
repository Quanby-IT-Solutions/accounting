"use client"

// Adapted from React Bits Tilted Card by David Haz. See LICENSE.md in this folder.
import { useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from "react"
import { motion, useReducedMotion, useSpring } from "framer-motion"

import styles from "./react-bits.module.css"

type TiltedCardProps = {
	children: ReactNode
	className?: string
	rotateAmplitude?: number
	scaleOnHover?: number
	magneticAmplitude?: number
	label?: string
}

const spring = { stiffness: 45, damping: 16, mass: 2 }
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** React Bits pointer-relative 3D tilt, adapted for layered artwork and keyboard input. */
export function TiltedCard({
	children,
	className = "",
	rotateAmplitude = 13,
	scaleOnHover = 1.025,
	magneticAmplitude = 0,
	label = "Interactive 3D artwork. Use the arrow keys to tilt and Escape to reset.",
}: TiltedCardProps) {
	const figureRef = useRef<HTMLDivElement>(null)
	const reducedMotion = useReducedMotion()
	const rotateX = useSpring(0, spring)
	const rotateY = useSpring(0, spring)
	const x = useSpring(0, spring)
	const y = useSpring(0, spring)
	const scale = useSpring(1, spring)
	const amplitude = clamp(rotateAmplitude, 0, 22)

	function handlePointer(event: PointerEvent<HTMLDivElement>) {
		if (reducedMotion || !figureRef.current) return
		const bounds = figureRef.current.getBoundingClientRect()
		const offsetX = (event.clientX - bounds.left - bounds.width / 2) / (bounds.width / 2)
		const offsetY = (event.clientY - bounds.top - bounds.height / 2) / (bounds.height / 2)
		rotateX.set(-clamp(offsetY, -1, 1) * amplitude)
		rotateY.set(clamp(offsetX, -1, 1) * amplitude)
		x.set(clamp(offsetX * (bounds.width / 2) * magneticAmplitude, -24, 24))
		y.set(clamp(offsetY * (bounds.height / 2) * magneticAmplitude, -24, 24))
		scale.set(scaleOnHover)
	}

	function reset() {
		rotateX.set(0)
		rotateY.set(0)
		x.set(0)
		y.set(0)
		scale.set(1)
	}

	function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
		if (reducedMotion) return
		const key = event.key
		if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Escape"].includes(key)) return
		event.preventDefault()
		if (key === "Escape") {
			reset()
			return
		}
		if (key === "ArrowLeft") rotateY.set(clamp(rotateY.get() - 5, -amplitude, amplitude))
		if (key === "ArrowRight") rotateY.set(clamp(rotateY.get() + 5, -amplitude, amplitude))
		if (key === "ArrowUp") rotateX.set(clamp(rotateX.get() + 5, -amplitude, amplitude))
		if (key === "ArrowDown") rotateX.set(clamp(rotateX.get() - 5, -amplitude, amplitude))
		scale.set(scaleOnHover)
	}

	return (
		<div
			ref={figureRef}
			className={`${styles.tiltStage} ${className}`}
			role="group"
			aria-label={label}
			tabIndex={0}
			onPointerMove={handlePointer}
			onPointerDown={handlePointer}
			onPointerLeave={reset}
			onPointerUp={event => {
				if (event.pointerType !== "mouse") reset()
			}}
			onPointerCancel={reset}
			onFocus={() => {
				if (!reducedMotion) scale.set(scaleOnHover)
			}}
			onBlur={reset}
			onKeyDown={handleKeyDown}
		>
			<motion.div
				className={styles.tiltBody}
				style={reducedMotion ? undefined : { rotateX, rotateY, x, y, scale }}
			>
				{children}
			</motion.div>
		</div>
	)
}
