"use client"

import type { ReactNode } from "react"
import { ArrowDown01Icon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import type { ApplicantApplication } from "@repo/contracts"

import { buttonVariants } from "@/core/components/ui/button"

import styles from "./marketing-onboarding-status.module.css"

export const WORKSPACE_PATH = "/dashboard"

const confettiPieces = Array.from({ length: 18 }, (_, index) => index)

const submittedOn = new Intl.DateTimeFormat("en-PH", {
	timeZone: "Asia/Manila",
	dateStyle: "long",
	timeStyle: "short",
})

/** What the applicant sees once the application is sent, until and after it is approved. */
export function ApplicationStatus({
	application,
	children,
}: {
	application: ApplicantApplication
	children: ReactNode
}) {
	const approved = application.status === "approved"
	const business = application.details.legalName
	const submittedAt = application.submittedAt
		? submittedOn.format(new Date(application.submittedAt))
		: null
	const stages = [
		{
			title: "Application submitted",
			text: submittedAt ?? "We have your application.",
			done: true,
		},
		{
			title: approved ? "Review complete" : "Under review",
			text: approved
				? "Your details and documents were approved."
				: "Our team is checking your details and documents.",
			done: approved,
		},
		{
			title: "Workspace ready",
			text: approved
				? "You can open your accounting workspace now."
				: "Opens here once your application is approved.",
			done: approved,
		},
	]

	return (
		<div className={styles.status}>
			<section className={styles.banner} aria-labelledby="application-status-title">
				<div className={styles.confetti} aria-hidden="true">
					{confettiPieces.map(piece => (
						<span key={piece} />
					))}
				</div>
				<span className={styles.seal} aria-hidden="true">
					<svg viewBox="0 0 48 48" fill="none">
						<path d="m14 25 7 7 14-15" pathLength="1" />
					</svg>
				</span>
				<h2 id="application-status-title" className={styles.title}>
					{approved
						? "Congratulations, you’re approved!"
						: "Congratulations, your application is in!"}
				</h2>
				<p className={styles.lead}>
					{approved ? (
						<>
							The accounting workspace
							{business ? (
								<>
									{" "}
									for <strong>{business}</strong>
								</>
							) : null}{" "}
							is ready.
						</>
					) : (
						<>
							Thank you for choosing invoices.ph. We received the application
							{business ? (
								<>
									{" "}
									for <strong>{business}</strong>
								</>
							) : null}{" "}
							and it’s now with our team.
						</>
					)}
				</p>
				{approved ? (
					// The workspace sends a new company on to setup. Only a full page load follows
					// that redirect; an in-app link leaves a blank page.
					<a
						href={WORKSPACE_PATH}
						className={buttonVariants({ size: "lg", className: "mt-5 h-11" })}
					>
						Open your workspace
					</a>
				) : null}
			</section>

			<section className={styles.card} aria-labelledby="application-progress-title">
				<h3 id="application-progress-title" className={styles.cardTitle}>
					{approved ? "Your progress" : "What happens next"}
				</h3>
				<ol className={styles.stages}>
					{stages.map((stage, index) => {
						const active = !stage.done && stages[index - 1]?.done === true
						return (
							<li
								key={stage.title}
								data-done={stage.done || undefined}
								data-active={active || undefined}
								aria-current={active ? "step" : undefined}
							>
								<span className={styles.marker} aria-hidden="true">
									{stage.done ? <HugeiconsIcon icon={Tick02Icon} strokeWidth={3} /> : index + 1}
								</span>
								<div>
									<p className={styles.stageTitle}>
										{stage.title}
										{stage.done ? <span className="sr-only"> (done)</span> : null}
									</p>
									<p className={styles.stageText}>{stage.text}</p>
								</div>
							</li>
						)
					})}
				</ol>
				{approved ? null : (
					<p className={styles.note}>
						This page updates on its own. We’ll email you once you’re approved, and if we need any
						changes, you’ll see the request here.
					</p>
				)}
			</section>

			<details className={`${styles.card} ${styles.details}`}>
				<summary>
					<span>
						<span className={styles.detailsTitle}>Submitted details and documents</span>
						<span className={styles.stageText}>
							{application.documents.length}{" "}
							{application.documents.length === 1 ? "document" : "documents"} uploaded
						</span>
					</span>
					<HugeiconsIcon icon={ArrowDown01Icon} className={styles.chevron} aria-hidden="true" />
				</summary>
				<div className={styles.detailsBody}>{children}</div>
			</details>
		</div>
	)
}
