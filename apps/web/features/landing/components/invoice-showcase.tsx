"use client"

import { useRef, useState } from "react"
import Link from "next/link"

import { ReceiptDocument } from "@/features/sales-invoice-official-receipt/components/receipt-document"

import { landingInvoiceReceipt, landingInvoiceTemplate } from "../lib/invoice-preview-data"
import styles from "./invoice-showcase.module.css"

const previewTemplate = {
	...landingInvoiceTemplate,
	brandName: "Quanby E-Invoicing",
	logoAlt: "Quanby E-Invoicing",
}
const previewReceipt = { ...landingInvoiceReceipt, sellerTradeName: "Quanby E-Invoicing" }

function InvoiceDocument() {
	return (
		<ReceiptDocument
			className="qb-receipt-preview-fit"
			receipt={previewReceipt}
			template={previewTemplate}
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
						<span className={styles.eyebrow}>Sales invoicing</span>
						<h2 id="invoice-showcase-title">
							Your business.
							<br />
							<span>On every invoice.</span>
						</h2>
						<p>
							Present your business clearly, from customer details and line items to VAT and the
							final amount due.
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
									<span>Quanby E-Invoicing · Sample document</span>
								</div>
							</div>
							<button
								type="button"
								className={styles.expandButton}
								aria-label="Expand invoice preview"
								onClick={openInvoice}
							>
								<ExpandIcon />
							</button>
						</figcaption>
						<div className={styles.paperStage}>
							<div
								className={styles.paperFrame}
								aria-label="Quanby E-Invoicing sales invoice preview"
							>
								<InvoiceDocument />
							</div>
						</div>
					</figure>
					<div className={styles.detailPanel} data-landing-reveal="">
						<ul className={styles.details} aria-label="Invoice details">
							<li>
								<strong>Your business identity</strong>
								<span>Your logo, registered business and customer details.</span>
							</li>
							<li>
								<strong>Clear line items</strong>
								<span>Descriptions, quantities, unit prices and amounts.</span>
							</li>
							<li>
								<strong>Totals at a glance</strong>
								<span>A breakdown of sales, VAT and the amount due.</span>
							</li>
						</ul>
						<div className={styles.actions}>
							<button type="button" onClick={openInvoice}>
								View full invoice <ExpandIcon />
							</button>
							<Link href="/accounting/receipt-template">
								Open in Quanby E-Invoicing <ArrowIcon />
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
							The actual Quanby E-Invoicing document layout, with demonstration details.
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
