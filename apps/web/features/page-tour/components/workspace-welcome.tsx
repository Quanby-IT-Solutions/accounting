"use client"

import { useEffect, useRef, useState, type RefObject } from "react"

import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { useSignOutMutation } from "@/features/auth/api/session.hooks"

import { SAMPLE_TERMS } from "../lib/sample-terms"
import styles from "./workspace-welcome.module.css"

const CONFETTI_PIECES = 18

/** Mounted inside the dialog, so its end exists when the observer starts. */
function TermsReader({
	scroller,
	onReachEnd,
}: {
	scroller: RefObject<HTMLDivElement | null>
	onReachEnd: () => void
}) {
	const end = useRef<HTMLDivElement>(null)

	useEffect(() => {
		if (!end.current) return
		// Seen by the observer also when all the terms fit without scrolling.
		const observer = new IntersectionObserver(
			entries => {
				if (entries.some(entry => entry.isIntersecting)) onReachEnd()
			},
			{ root: scroller.current }
		)
		observer.observe(end.current)
		return () => observer.disconnect()
	}, [scroller, onReachEnd])

	return (
		<div
			ref={scroller}
			className={styles.terms}
			role="region"
			aria-label="Terms and conditions"
			tabIndex={0}
		>
			{SAMPLE_TERMS.map(section => (
				<section key={section.title}>
					<h3>{section.title}</h3>
					<p>{section.body}</p>
				</section>
			))}
			<div ref={end} className={styles.end} />
		</div>
	)
}

/** Shown once after setup. It closes only when the terms are agreed to, or by logging out. */
export function WorkspaceWelcome({
	stage,
	onContinue,
	onAgree,
}: {
	stage: "congratulations" | "terms"
	onContinue: () => void
	onAgree: () => void
}) {
	const signOut = useSignOutMutation()
	const [readToEnd, setReadToEnd] = useState(false)
	const [markRead] = useState(() => () => setReadToEnd(true))
	const scroller = useRef<HTMLDivElement>(null)
	if (stage === "congratulations")
		return (
			<Dialog key="congratulations" open>
				<DialogContent showCloseButton={false} className={`${styles.congratulations} sm:max-w-md`}>
					<div className={styles.confetti} aria-hidden="true">
						{Array.from({ length: CONFETTI_PIECES }, (_, index) => (
							<span key={index} />
						))}
					</div>
					<span className={styles.seal} aria-hidden="true">
						<svg viewBox="0 0 48 48" fill="none">
							<path d="m14 25 7 7 14-15" pathLength="1" />
						</svg>
					</span>
					<DialogTitle className={styles.title}>Congratulations, you’re all set!</DialogTitle>
					<DialogDescription className={styles.lead}>
						You’ve finished setting up your invoicing workspace. Next, review the terms and
						conditions, then we’ll take you to your dashboard.
					</DialogDescription>
					<Button type="button" size="lg" className="mt-4 h-11 w-full" onClick={onContinue}>
						Continue
					</Button>
				</DialogContent>
			</Dialog>
		)

	return (
		<Dialog key="terms" open>
			<DialogContent showCloseButton={false} className="sm:max-w-2xl" initialFocus={scroller}>
				<DialogHeader className="pr-0">
					<DialogTitle className="text-lg">Terms and conditions</DialogTitle>
					<DialogDescription>
						Please read and agree to these terms to use your workspace. This is sample text.
					</DialogDescription>
				</DialogHeader>
				<TermsReader scroller={scroller} onReachEnd={markRead} />
				<div className={styles.footer}>
					<p role="status" className="text-muted-foreground text-xs">
						{readToEnd ? "You’ve reached the end." : "Scroll to the end to continue."}
					</p>
					<div className={styles.actions}>
						<Button
							type="button"
							variant="ghost"
							className="h-11"
							disabled={signOut.isPending}
							onClick={() => signOut.mutate()}
						>
							{signOut.isPending ? "Logging out..." : "Log out"}
						</Button>
						<Button type="button" className="h-11" disabled={!readToEnd} onClick={onAgree}>
							I’ve read and agree
						</Button>
					</div>
				</div>
			</DialogContent>
		</Dialog>
	)
}
