"use client"

import { useEffect, useState } from "react"
import { useTheme } from "next-themes"

import styles from "./auth-page-shell.module.css"

export function AuthThemeControls({ className }: { className?: string } = {}) {
	const { resolvedTheme, setTheme } = useTheme()
	const [mounted, setMounted] = useState(false)
	useEffect(() => setMounted(true), [])

	return (
		<div
			className={[styles.themeControls, className].filter(Boolean).join(" ")}
			role="group"
			aria-label="Color theme"
		>
			<button
				type="button"
				className={styles.themeChoice}
				aria-label="Use light theme"
				aria-pressed={mounted && resolvedTheme === "light"}
				disabled={!mounted}
				onClick={() => setTheme("light")}
			>
				<svg
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					strokeWidth="1.6"
					aria-hidden="true"
				>
					<circle cx="12" cy="12" r="3.5" />
					<path
						d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
						strokeLinecap="round"
					/>
				</svg>
				Light
			</button>
			<button
				type="button"
				className={styles.themeChoice}
				aria-label="Use dark theme"
				aria-pressed={mounted && resolvedTheme === "dark"}
				disabled={!mounted}
				onClick={() => setTheme("dark")}
			>
				<svg
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					strokeWidth="1.6"
					aria-hidden="true"
				>
					<path
						d="M20.5 13.2A8.6 8.6 0 0 1 10.8 3.5 8.7 8.7 0 1 0 20.5 13.2Z"
						strokeLinejoin="round"
					/>
				</svg>
				Dark
			</button>
		</div>
	)
}
