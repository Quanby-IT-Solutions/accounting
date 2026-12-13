"use client"

import Link from "next/link"

import { OfficialSupportLink, openOfficialSupport } from "./marketing-support-handoff"
import styles from "./marketing-support.module.css"

const contactRoles = ["Client", "Partner", "Business or enterprise", "Someone else"]

const contactTopics = [
	"Getting started",
	"Using the service",
	"ID verification",
	"Fees and billing",
	"Invoices and documents",
	"Partnerships",
	"Agreements",
	"Technical issue",
	"Enterprise teams or API",
	"Something else",
]

export function MarketingContact() {
	return (
		<section className="marketing-page">
			<div className="marketing-container">
				<header className={styles.header}>
					<p className="marketing-eyebrow">Contact</p>
					<h1 className="marketing-title">Contact support</h1>
					<p className="marketing-lead">
						Tell us who you are and what you need. The live support form stores your ticket so the
						team can follow up.
					</p>
				</header>
				<div className={styles.contactGrid}>
					<aside className={styles.sideCards} aria-label="Support information">
						<div className={styles.supportCard}>
							<h2>What happens next</h2>
							<p>
								After you send a ticket on invoices.ph, you will get a reference number. Keep it
								with the email address you used so you can track the ticket.
							</p>
							<Link className="marketing-link" href="/track">
								Track a ticket
							</Link>
						</div>
						<div className={styles.supportCard}>
							<h2>Email</h2>
							<p>Quanby Solutions, Inc.</p>
							<a className="marketing-link" href="mailto:support@invoices.ph">
								support@invoices.ph
							</a>
						</div>
						<div className={styles.supportCard}>
							<h2>Office</h2>
						</div>
						<div className={styles.supportCard}>
							<h2>Sales and agreements</h2>
							<p>Pricing is available on request.</p>
						</div>
					</aside>
					<form
						className={`${styles.formCard} ${styles.fields}`}
						onSubmit={event => {
							event.preventDefault()
							openOfficialSupport("contact")
						}}
					>
						<p className={styles.handoff}>
							<OfficialSupportLink destination="contact" className="marketing-link">
								Open the live support form
							</OfficialSupportLink>{" "}
							to send your details and attachments securely.
						</p>
						<div className={styles.fieldRow}>
							<label className={styles.field}>
								Name
								<input required autoComplete="name" />
							</label>
							<label className={styles.field}>
								Email
								<input required type="email" autoComplete="email" />
							</label>
						</div>
						<div className={styles.fieldRow}>
							<label className={styles.field}>
								I am a
								<select required defaultValue="">
									<option value="">Choose one</option>
									{contactRoles.map(role => (
										<option key={role}>{role}</option>
									))}
								</select>
							</label>
							<label className={styles.field}>
								Topic
								<select required defaultValue="">
									<option value="">Choose one</option>
									{contactTopics.map(topic => (
										<option key={topic}>{topic}</option>
									))}
								</select>
							</label>
						</div>
						<label className={styles.field}>
							Message
							<textarea required rows={6} />
							<small>
								Include your invoice or reference number and a short description of the issue, if
								you know them.
							</small>
						</label>
						<label className={styles.field}>
							Attachment
							<input
								type="file"
								accept="application/pdf,image/*,text/plain,.doc,.docx"
								onChange={event => {
									const size = event.currentTarget.files?.[0]?.size ?? 0
									event.currentTarget.setCustomValidity(
										size > 25 * 1024 * 1024 ? "Choose a file up to 25 MB." : ""
									)
								}}
							/>
							<small>Optional. PDF, image, text, or Word file, up to 25 MB.</small>
						</label>
						<p className={styles.privacy}>
							invoices.ph uses the details in this form to handle your support request under the
							Data Privacy Act of 2012 (RA 10173).{" "}
							<Link className="marketing-link" href="/privacy-policy">
								Privacy notice
							</Link>
							.
						</p>
						<label className={styles.checkbox}>
							<input required type="checkbox" />
							<span>
								I have read the privacy notice (version 2026-10-17) and I consent to this use of my
								personal data.
							</span>
						</label>
						<div className={styles.actions}>
							<button type="submit" className="marketing-button">
								Continue to send ticket
							</button>
						</div>
					</form>
				</div>
			</div>
		</section>
	)
}

export function MarketingTrack() {
	return (
		<section className="marketing-page">
			<div className={styles.track}>
				<header className={styles.header}>
					<p className="marketing-eyebrow">Support</p>
					<h1 className="marketing-title">Track a ticket</h1>
					<p className="marketing-lead">
						Enter the reference from your confirmation and the email address you used. You can also
						open the link from the acknowledgement email.
					</p>
				</header>
				<form
					className={`${styles.formCard} ${styles.fields}`}
					onSubmit={event => {
						event.preventDefault()
						openOfficialSupport("track")
					}}
				>
					<p className={styles.handoff}>
						<OfficialSupportLink destination="track" className="marketing-link">
							Open live ticket tracking
						</OfficialSupportLink>{" "}
						to look up your reference securely.
					</p>
					<label className={styles.field}>
						Reference
						<input required autoComplete="off" />
					</label>
					<label className={styles.field}>
						Email
						<input required type="email" autoComplete="email" />
					</label>
					<div className={styles.actions}>
						<button type="submit" className="marketing-button">
							Show ticket on invoices.ph
						</button>
					</div>
				</form>
				<p className={styles.footnote}>
					<Link className="marketing-link" href="/contact">
						Contact support
					</Link>
				</p>
			</div>
		</section>
	)
}
