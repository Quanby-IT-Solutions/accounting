import { landingInvoiceReceipt } from "../lib/invoice-preview-data"
import styles from "./landing-hero-preview.module.css"

const invoice = landingInvoiceReceipt
const lines = [
	{ name: "Consulting service", amount: 400 },
	{ name: "Office supplies", amount: 250 },
	{ name: "Delivery", amount: 150 },
	{ name: "Software support", amount: 500 },
	{ name: "Training session", amount: 300 },
]

function amount(value: number) {
	return value.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function Check() {
	return (
		<svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
			<path
				d="m5 10 3 3 7-7"
				stroke="currentColor"
				strokeWidth="1.8"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		</svg>
	)
}

/** Illustrative sample values only. This component never loads or posts accounting records. */
export function LandingHeroPreview() {
	return (
		<div
			id="scene"
			className={styles.stage}
			role="group"
			aria-label="Sample invoice and balanced journal preview"
		>
			<div className={styles.stageLabel}>
				<span /> A little more clarity. Every day.
			</div>
			<div className={styles.orbit} aria-hidden="true" />
			<article className={styles.workspace}>
				<div className={styles.windowBar}>
					<span className={styles.windowDots} aria-hidden="true">
						<i />
						<i />
						<i />
					</span>
					<span>Quanby workspace</span>
					<span className={styles.sample}>Sample</span>
				</div>
				<div className={styles.document}>
					<div className={styles.documentHeading}>
						<div>
							<p>Sales invoice</p>
							<h2>Every detail, together.</h2>
						</div>
						<span className={styles.draft}>Draft</span>
					</div>
					<div className={styles.parties}>
						<div>
							<span>Billed to</span>
							<strong>{invoice.customerName}</strong>
						</div>
						<div>
							<span>Invoice number</span>
							<strong>#{invoice.documentNo}</strong>
						</div>
					</div>
					<table>
						<caption className={styles.srOnly}>
							Sample invoice line items in Philippine pesos
						</caption>
						<thead>
							<tr>
								<th scope="col">Description</th>
								<th scope="col">Amount</th>
							</tr>
						</thead>
						<tbody>
							{lines.map(line => (
								<tr key={line.name}>
									<td>{line.name}</td>
									<td>{amount(line.amount)}</td>
								</tr>
							))}
						</tbody>
					</table>
					<dl className={styles.totals}>
						<div>
							<dt>VATable sales</dt>
							<dd>₱{amount(invoice.vatableSales)}</dd>
						</div>
						<div>
							<dt>VAT · 12%</dt>
							<dd>₱{amount(invoice.outputVat)}</dd>
						</div>
						<div className={styles.total}>
							<dt>Invoice total</dt>
							<dd>₱{amount(invoice.netAmount)}</dd>
						</div>
					</dl>
				</div>
			</article>
			<div className={styles.connected}>
				<article className={styles.journal}>
					<div className={styles.journalHeading}>
						<span className={styles.journalIcon} aria-hidden="true">
							<svg viewBox="0 0 20 20" fill="none">
								<rect
									x="4"
									y="3"
									width="12"
									height="14"
									rx="2"
									stroke="currentColor"
									strokeWidth="1.3"
								/>
								<path
									d="M7 7h6M7 10h6M7 13h3"
									stroke="currentColor"
									strokeWidth="1.3"
									strokeLinecap="round"
								/>
							</svg>
						</span>
						<div>
							<h3>Connected to your books</h3>
							<p>Sample journal preview</p>
						</div>
						<Check />
					</div>
					<div className={styles.journalRow}>
						<span>Accounts receivable</span>
						<strong>₱{amount(invoice.netAmount)}</strong>
						<small>DR</small>
					</div>
					<div className={styles.journalRow}>
						<span>Sales &amp; output VAT</span>
						<strong>₱{amount(invoice.netAmount)}</strong>
						<small>CR</small>
					</div>
					<div className={styles.balanced}>
						<span /> Balanced. Ready for review.
					</div>
				</article>
				<div className={styles.formNote}>
					<span className={styles.formIcon} aria-hidden="true">
						<svg viewBox="0 0 24 24" fill="none">
							<path
								d="M7 3h7l4 4v14H6V3h1Z"
								stroke="currentColor"
								strokeWidth="1.4"
								strokeLinejoin="round"
							/>
							<path
								d="M14 3v5h4M9 12h6M9 16h4"
								stroke="currentColor"
								strokeWidth="1.4"
								strokeLinecap="round"
							/>
						</svg>
					</span>
					<strong>
						From your books
						<br />
						to BIR drafts.
					</strong>
					<span>Prepare with confidence.</span>
				</div>
			</div>
			<p className={styles.disclaimer}>
				Illustrative sample · Not a posted transaction or filed return
			</p>
		</div>
	)
}
