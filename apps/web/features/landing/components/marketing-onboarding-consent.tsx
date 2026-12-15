"use client"

import { useEffect, useRef, useState, type MouseEvent } from "react"

import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"

import { PrivacyPolicyText } from "./marketing-information"
import { informationPageCopy } from "./marketing-information-content"
import styles from "./marketing-onboarding-consent.module.css"
import formStyles from "./marketing-support.module.css"

/** Links in the policy open in a new tab, so the applicant keeps their place in the form. */
function openLinkInNewTab(event: MouseEvent<HTMLElement>) {
	const link = event.target instanceof Element ? event.target.closest("a") : null
	if (!link || link.protocol === "mailto:") return
	event.preventDefault()
	window.open(link.href, "_blank", "noopener,noreferrer")
}

function PolicyReader({
	scroller,
	onReachEnd,
}: {
	scroller: React.RefObject<HTMLDivElement | null>
	onReachEnd: () => void
}) {
	const end = useRef<HTMLDivElement>(null)

	useEffect(() => {
		if (!end.current) return
		// Seen by the observer also when the whole policy fits without scrolling.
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
			className={styles.policy}
			role="region"
			aria-label={informationPageCopy.privacy.title}
			tabIndex={0}
			onClickCapture={openLinkInNewTab}
		>
			<PrivacyPolicyText />
			<div ref={end} className={styles.end} />
		</div>
	)
}

/** The box can be checked only after the policy was scrolled to its end. */
export function PrivacyConsent({
	agreed,
	onAgreedChange,
}: {
	agreed: boolean
	onAgreedChange: (agreed: boolean) => void
}) {
	const [open, setOpen] = useState(false)
	const [read, setRead] = useState(agreed)
	const [markRead] = useState(() => () => setRead(true))
	const scroller = useRef<HTMLDivElement>(null)

	return (
		<div className={styles.consent}>
			<div className={formStyles.checkbox}>
				<input
					id="onboarding-consent"
					required
					type="checkbox"
					checked={agreed}
					aria-describedby="onboarding-consent-hint"
					onChange={event => {
						if (read) onAgreedChange(event.currentTarget.checked)
						else setOpen(true)
					}}
				/>
				<span>
					<label htmlFor="onboarding-consent">I’ve read the </label>
					<button type="button" className={styles.link} onClick={() => setOpen(true)}>
						privacy policy
					</button>
					<label htmlFor="onboarding-consent">
						{" "}
						and consent to the use of my information for onboarding.
					</label>
				</span>
			</div>
			<p id="onboarding-consent-hint" className={styles.hint}>
				{agreed
					? "Thank you. You can now submit your application."
					: read
						? "Check the box to submit your application."
						: "Open the privacy policy and scroll to the end to check this box."}
			</p>
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent className="sm:max-w-3xl" initialFocus={scroller}>
					<DialogHeader>
						<DialogTitle className="text-lg">{informationPageCopy.privacy.title}</DialogTitle>
						<DialogDescription>{informationPageCopy.privacy.updated}</DialogDescription>
					</DialogHeader>
					<PolicyReader scroller={scroller} onReachEnd={markRead} />
					<div className={styles.footer}>
						<p role="status" className={styles.hint}>
							{read ? "You’ve reached the end." : "Scroll to the end to continue."}
						</p>
						<Button
							type="button"
							className="h-11"
							disabled={!read}
							onClick={() => {
								onAgreedChange(true)
								setOpen(false)
							}}
						>
							I’ve read and agree
						</Button>
					</div>
				</DialogContent>
			</Dialog>
		</div>
	)
}
