"use client"

import { useRef, useState } from "react"
import Link from "next/link"

import { ReceiptDocument } from "@/features/sales-invoice-official-receipt/components/receipt-document"

import { landingInvoiceReceipt, landingInvoiceTemplate } from "../lib/invoice-preview-data"
import styles from "./invoice-showcase.module.css"

const invoiceDetails = [
	{
		title: "Make it yours",
		description: "Your logo, registered business details and customer information.",
	},
	{
		title: "Keep every line clear",
		description: "Descriptions, quantities, unit prices and amounts in a structured layout.",
	},
	{
		title: "Bring the totals together",
		description: "A clear breakdown of sales, VAT and the final amount due.",
	},
]

function InvoiceDocument() {
	return (
		<ReceiptDocument
			className="qb-receipt-preview-fit"
			receipt={landingInvoiceReceipt}
			template={landingInvoiceTemplate}
		/>
	)
}

function ArrowIcon() {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
			<path d="M4 12h16m-6-6 6 6-6 6" />
		</svg>
	)
}

function ExpandIcon() {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
			<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6m0 6 7-7" />
		</svg>
	)
}

export function InvoiceShowcase() {
	const dialogRef = useRef<HTMLDialogElement>(null)
	const [actualSize, setActualSize] = useState(false)
	const openInvoice = () => {
		setActualSize(false)
		dialogRef.current?.showModal()
	}

	return (
		<section id="invoice" className={styles.section} aria-labelledby="invoice-showcase-title">
			<div className={styles.container}>
				<div className={styles.copy}>
					<div className={styles.intro} data-landing-reveal="">
						<span className={styles.eyebrow}>From the first line to the final total</span>
						<h2 id="invoice-showcase-title">
							Put your business
							<br />
							<span>on every invoice.</span>
						</h2>
						<p>
							Give every transaction a clear paper trail. Business details, line items, and tax
							breakdowns come together in a document your team can review.
						</p>
					</div>
					<figure className={`${styles.showcase} ${styles.paperTray}`} data-landing-reveal="">
						<figcaption className={styles.previewHeader}>
							<div className={styles.previewLabel}>
								<svg
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									strokeWidth="1.5"
									aria-hidden="true"
								>
									<path d="M6 3h8l4 4v14H6V3Zm8 0v5h4M9 12h6M9 16h6" />
								</svg>
								<div>
									<strong>Sales invoice</strong>
									<span>Document preview</span>
								</div>
							</div>
							<span className={styles.sampleBadge}>Sample</span>
							<button
								type="button"
								className={styles.expandButton}
								aria-label="Expand invoice preview"
								onClick={openInvoice}
							>
								<ExpandIcon />
								<span>Expand</span>
							</button>
						</figcaption>
						<div className={styles.paperStage}>
							<div
								className={styles.paperFrame}
								aria-label="Quanby Computerized Accounting System sales invoice preview"
							>
								<InvoiceDocument />
							</div>
						</div>
						<div className={styles.previewFootnote}>
							<span className={styles.previewDot} aria-hidden="true" />
							Demonstration only. Not an issued tax document.
						</div>
					</figure>
					<div className={styles.detailPanel} data-landing-reveal="">
						<p className={styles.stageLabel}>THE SOURCE DOCUMENT</p>
						<h3 className={styles.detailsHeading}>
							Every detail.
							<br />
							In the right place.
						</h3>
						<ul className={styles.details} aria-label="Invoice details">
							{invoiceDetails.map((detail, index) => (
								<li key={detail.title}>
									<span className={styles.detailNumber} aria-hidden="true">
										0{index + 1}
									</span>
									<div>
										<strong>{detail.title}</strong>
										<span>{detail.description}</span>
									</div>
								</li>
							))}
						</ul>
						<div className={styles.actions}>
							<button type="button" onClick={openInvoice}>
								View full invoice <ExpandIcon />
							</button>
							<Link href="/accounting/receipt-template">
								Open invoice workspace <ArrowIcon />
							</Link>
						</div>
					</div>
				</div>
			</div>

			<dialog
				ref={dialogRef}
				className={styles.invoiceDialog}
				aria-labelledby="invoice-document-dialog-title"
				aria-describedby="invoice-document-dialog-description"
				onClick={event => {
					if (event.target === event.currentTarget) dialogRef.current?.close()
				}}
			>
				<div className={styles.dialogHeader}>
					<div>
						<h3 id="invoice-document-dialog-title">Sales invoice</h3>
						<p id="invoice-document-dialog-description">
							A sample Quanby sales invoice with demonstration business details.
						</p>
					</div>
					<div className={styles.dialogActions}>
						<button
							type="button"
							className={styles.sizeToggle}
							aria-pressed={actualSize}
							aria-controls="invoice-document-viewer"
							onClick={() => setActualSize(value => !value)}
						>
							{actualSize ? "Fit width" : "Actual size"}
						</button>
						<button
							type="button"
							className={styles.closeButton}
							aria-label="Close invoice preview"
							onClick={() => dialogRef.current?.close()}
						>
							<svg
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								strokeWidth="1.5"
								aria-hidden="true"
							>
								<path d="m6 6 12 12M6 18 18 6" />
							</svg>
						</button>
					</div>
				</div>
				<div
					id="invoice-document-viewer"
					className={styles.dialogViewport}
					data-actual-size={actualSize}
					role="region"
					tabIndex={0}
					aria-label="Full invoice document"
				>
					<div className={styles.dialogPaper}>
						<InvoiceDocument />
					</div>
				</div>
			</dialog>
		</section>
	)
}
