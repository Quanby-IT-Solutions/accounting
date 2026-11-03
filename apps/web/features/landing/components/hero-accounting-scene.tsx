import styles from "./hero-accounting-scene.module.css"

function DocumentIcon() {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
			<path d="M6 3h8l4 4v14H6V3Zm8 0v5h4M9 12h6M9 16h4" />
		</svg>
	)
}

export function HeroAccountingScene() {
	return (
		<figure className={styles.scene}>
			<div className={styles.artwork} aria-hidden="true">
				<div className={styles.orbit} />
				<div className={styles.workspace}>
					<div className={styles.topbar}>
						<div className={styles.brand}>
							<span>Q</span>
							<strong>Quanby</strong>
						</div>
						<span className={styles.sampleTag}>Sample workspace</span>
					</div>
					<div className={styles.workspaceBody}>
						<div className={styles.rail}>
							<span className={styles.railActive}>
								<i />
								<i />
								<i />
								<i />
							</span>
							<DocumentIcon />
							<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
								<path d="M4 5h7v15H4V5Zm10 0h6v15h-6V5ZM7 9v4m10-4v4" />
							</svg>
							<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
								<path d="M4 4v16h16M8 16v-5m5 5V7m5 9v-6" />
							</svg>
						</div>
						<div className={styles.content}>
							<div className={styles.contentHeading}>
								<span>BUSINESS OVERVIEW</span>
								<strong>Your records. Connected.</strong>
							</div>
							<div className={styles.chart}>
								<div className={styles.chartHeading}>
									<span>Sales activity</span>
									<span>Illustrative</span>
								</div>
								<div className={styles.bars}>
									{[28, 42, 35, 60, 49, 72, 57, 90, 76, 100].map((height, index) => (
										<span key={index} style={{ height: `${height}%` }} />
									))}
								</div>
								<div className={styles.chartLabels}>
									<span>01</span>
									<span>15</span>
									<span>30</span>
								</div>
							</div>
							<div className={styles.entries}>
								<span>CONNECTED RECORDS</span>
								<div>
									<span className={styles.entryIcon}>
										<DocumentIcon />
									</span>
									<span>Sales invoice</span>
									<strong>₱35,840</strong>
								</div>
								<div>
									<span className={styles.entryIcon}>↗</span>
									<span>Journal entry</span>
									<span className={styles.entryStatus}>Linked</span>
								</div>
							</div>
						</div>
					</div>
				</div>
				<div className={styles.connectedBadge}>
					<span className={styles.badgeIcon}>✓</span>
					<div>
						<strong>One connected record.</strong>
						<span>Source → Books → Reports</span>
					</div>
				</div>
				<div className={styles.invoice}>
					<div className={styles.invoiceHeader}>
						<span>Q</span>
						<span>DEMONSTRATION</span>
					</div>
					<strong className={styles.invoiceTitle}>Sales invoice</strong>
					<span className={styles.invoiceReference}>DEMO-2026-003</span>
					<div className={styles.invoiceCustomer}>
						<span>BILLED TO</span>
						<strong>Sample customer</strong>
					</div>
					<div className={styles.invoiceLine}>
						<span>Sales</span>
						<span>₱32,000.00</span>
					</div>
					<div className={styles.invoiceLine}>
						<span>VAT</span>
						<span>₱3,840.00</span>
					</div>
					<div className={styles.invoiceTotal}>
						<span>Total amount</span>
						<strong>₱35,840.00</strong>
					</div>
					<span className={styles.invoiceFooter}>Sample document · For illustration</span>
				</div>
			</div>
			<figcaption>Illustrative workspace · Sample data</figcaption>
		</figure>
	)
}
