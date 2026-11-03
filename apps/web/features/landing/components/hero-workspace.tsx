"use client"

import { useId, useRef, useState } from "react"

import styles from "./hero-workspace.module.css"

const tabs = [
	{ id: "overview", label: "Overview" },
	{ id: "books", label: "Books" },
	{ id: "reports", label: "Reports" },
] as const

type PreviewTab = (typeof tabs)[number]["id"]
type IconKind = "grid" | "invoice" | "books" | "chart" | "check"

function PreviewIcon({ kind }: { kind: IconKind }) {
	return (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.5"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			{kind === "grid" ? (
				<>
					<rect x="4" y="4" width="6" height="6" rx="1.5" />
					<rect x="14" y="4" width="6" height="6" rx="1.5" />
					<rect x="4" y="14" width="6" height="6" rx="1.5" />
					<rect x="14" y="14" width="6" height="6" rx="1.5" />
				</>
			) : kind === "invoice" ? (
				<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6M9 16h4" />
			) : kind === "books" ? (
				<path d="M4 5h7v15H4zM14 5h6v15h-6zM7 9v4M17 9v4" />
			) : kind === "chart" ? (
				<path d="M4 4v16h16M8 15l4-5 4 2 4-7" />
			) : (
				<path d="m5 12 4 4L19 6" />
			)}
		</svg>
	)
}

function DocumentContext() {
	return (
		<aside className={styles.context} aria-label="Illustrative connected document">
			<div className={styles.contextHeading}>
				<span>THE SOURCE BEHIND THE NUMBERS</span>
				<span aria-hidden="true">↗</span>
			</div>
			<div className={styles.document}>
				<div className={styles.documentBrand}>
					<span>Q</span>
					<div>
						<strong>Sample company</strong>
						<small>Illustrative document</small>
					</div>
					<PreviewIcon kind="invoice" />
				</div>
				<div className={styles.documentTitle}>
					<span>SALES INVOICE</span>
					<strong>DEMO-2026-003</strong>
				</div>
				<div className={styles.documentCustomer}>
					<span>BILLED TO</span>
					<strong>Sample Office Supplies</strong>
				</div>
				<div className={styles.documentLines} aria-hidden="true">
					<span />
					<span />
					<span />
				</div>
				<div className={styles.documentTotal}>
					<span>Total amount</span>
					<strong>₱35,840.00</strong>
				</div>
				<span className={styles.documentStatus}>
					<PreviewIcon kind="check" />
					Sample paid invoice
				</span>
			</div>
			<div className={styles.contextFlow}>
				{[
					{
						icon: "invoice" as const,
						title: "Source document",
						detail: "Keep the original reference",
					},
					{
						icon: "books" as const,
						title: "Books of accounts",
						detail: "Follow the accounting entry",
					},
					{
						icon: "chart" as const,
						title: "Reports for review",
						detail: "Bring the record into context",
					},
				].map(item => (
					<div key={item.title}>
						<span>
							<PreviewIcon kind={item.icon} />
						</span>
						<div>
							<strong>{item.title}</strong>
							<small>{item.detail}</small>
						</div>
					</div>
				))}
			</div>
		</aside>
	)
}

export function HeroWorkspace() {
	const [active, setActive] = useState<PreviewTab>("overview")
	const id = useId()
	const tabRefs = useRef<Array<HTMLButtonElement | null>>([])

	return (
		<figure className={styles.preview}>
			<div className={styles.previewHeading}>
				<span>THE CONNECTED ACCOUNTING WORKSPACE</span>
				<span className={styles.sampleLabel}>Interactive preview · Illustrative data</span>
			</div>
			<div className={styles.frame}>
				<div className={styles.rail} aria-hidden="true">
					<div className={styles.brand}>
						<span className={styles.mark}>
							Q<span />
						</span>
						<div>
							<strong>Quanby</strong>
							<small>Accounting workspace</small>
						</div>
					</div>
					<span className={styles.railLabel}>WORKSPACE</span>
					<div className={styles.railItem} data-active={active === "overview"}>
						<PreviewIcon kind="grid" />
						<span>Overview</span>
					</div>
					<div className={styles.railItem}>
						<PreviewIcon kind="invoice" />
						<span>Source documents</span>
					</div>
					<div className={styles.railItem} data-active={active === "books"}>
						<PreviewIcon kind="books" />
						<span>Books of accounts</span>
					</div>
					<div className={styles.railItem} data-active={active === "reports"}>
						<PreviewIcon kind="chart" />
						<span>Reports & forms</span>
					</div>
					<div className={styles.railBottom}>
						<span>QA</span>
						<div>
							<strong>Your workspace</strong>
							<small>Sample company</small>
						</div>
					</div>
				</div>
				<div className={styles.canvas}>
					<div className={styles.topbar}>
						<span>
							Accounting <span aria-hidden="true">/</span>{" "}
							<strong>
								{active === "overview"
									? "Business overview"
									: active === "books"
										? "Books of accounts"
										: "Reports & forms"}
							</strong>
						</span>
						<span className={styles.companyLabel}>
							<span className={styles.companyDot} aria-hidden="true" />
							Sample company
						</span>
					</div>
					<div className={styles.workspace}>
						<div className={styles.main}>
							<div className={styles.workspaceHeading}>
								<div>
									<span className={styles.overline}>YOUR BUSINESS, IN CONTEXT</span>
									<h2>
										{active === "overview"
											? "Business overview"
											: active === "books"
												? "Connected books"
												: "Reports & forms"}
									</h2>
								</div>
								<span className={styles.period}>October 2026</span>
							</div>
							<div
								className={styles.tabs}
								role="tablist"
								aria-label="Explore the workspace preview"
							>
								{tabs.map((tab, index) => (
									<button
										key={tab.id}
										type="button"
										role="tab"
										id={`${id}-${tab.id}-tab`}
										aria-controls={`${id}-panel`}
										aria-selected={active === tab.id}
										tabIndex={active === tab.id ? 0 : -1}
										ref={element => {
											tabRefs.current[index] = element
										}}
										onClick={() => setActive(tab.id)}
										onKeyDown={event => {
											let next: number | undefined
											if (event.key === "ArrowRight") next = (index + 1) % tabs.length
											if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length
											if (event.key === "Home") next = 0
											if (event.key === "End") next = tabs.length - 1
											if (next !== undefined) {
												event.preventDefault()
												setActive(tabs[next]!.id)
												tabRefs.current[next]?.focus()
											}
										}}
									>
										{tab.label}
									</button>
								))}
							</div>
							<div
								id={`${id}-panel`}
								role="tabpanel"
								aria-labelledby={`${id}-${active}-tab`}
								tabIndex={0}
								className={styles.panel}
							>
								{active === "overview" ? (
									<div className={styles.overview} key="overview">
										<div className={styles.metrics}>
											<div>
												<span>Total sales</span>
												<strong>
													<small>PHP</small>342,720<span>.00</span>
												</strong>
												<small>Posted sales invoices</small>
											</div>
											<div>
												<span>Collections</span>
												<strong>
													<small>PHP</small>266,560<span>.00</span>
												</strong>
												<small>Recorded customer payments</small>
											</div>
										</div>
										<div className={styles.chartPanel}>
											<div className={styles.chartHeading}>
												<span>Sales & collections</span>
												<span>
													<i />
													Sales <i />
													Collections
												</span>
											</div>
											<svg
												className={styles.chart}
												viewBox="0 0 440 128"
												preserveAspectRatio="none"
												role="img"
												aria-label="Illustrative sales and collections over six months"
											>
												<defs>
													<linearGradient id={`${id}-chart`} x1="0" y1="0" x2="0" y2="1">
														<stop stopColor="#3b6fff" stopOpacity=".2" />
														<stop offset="1" stopColor="#3b6fff" stopOpacity="0" />
													</linearGradient>
												</defs>
												<path d="M0 20h440M0 60h440M0 100h440" className={styles.chartGrid} />
												<path
													d="M0 105C35 100 55 91 88 86S145 78 176 71s59-4 88-13 58-15 88-26 59-22 88-29V128H0Z"
													fill={`url(#${id}-chart)`}
												/>
												<path
													d="M0 105C35 100 55 91 88 86S145 78 176 71s59-4 88-13 58-15 88-26 59-22 88-29"
													className={styles.salesLine}
												/>
												<path
													d="M0 118c35-3 58-11 88-16s57-10 88-14 58-7 88-12 58-7 88-14 59-8 88-14"
													className={styles.collectionLine}
												/>
											</svg>
											<div className={styles.chartMonths}>
												<span>May</span>
												<span>Jun</span>
												<span>Jul</span>
												<span>Aug</span>
												<span>Sep</span>
												<span>Oct</span>
											</div>
										</div>
										<div className={styles.invoiceRow}>
											<span className={styles.documentIcon}>
												<PreviewIcon kind="invoice" />
											</span>
											<div>
												<strong>Sales invoice</strong>
												<span>DEMO-2026-003</span>
											</div>
											<strong>₱35,840.00</strong>
											<span className={styles.status}>Paid</span>
										</div>
									</div>
								) : active === "books" ? (
									<div className={styles.records} key="books">
										<p>Follow the record, from source to books.</p>
										{[
											{
												title: "Sales invoice",
												detail: "Your source document",
												icon: "invoice" as const,
											},
											{
												title: "Sales Book Journal",
												detail: "Review sales and tax treatment",
												icon: "books" as const,
											},
											{
												title: "General ledger",
												detail: "Account entries and source references",
												icon: "chart" as const,
											},
										].map((record, index) => (
											<div className={styles.record} key={record.title}>
												<span className={styles.documentIcon}>
													<PreviewIcon kind={record.icon} />
												</span>
												<div>
													<strong>{record.title}</strong>
													<span>{record.detail}</span>
												</div>
												<small>0{index + 1}</small>
											</div>
										))}
										<div className={styles.panelNote}>
											<PreviewIcon kind="check" />
											Connected records. Clearer review.
										</div>
									</div>
								) : (
									<div className={styles.records} key="reports">
										<p>Bring the details into a bigger picture.</p>
										{[
											{ title: "Trial balance", detail: "Review debit and credit balances" },
											{
												title: "Financial statements",
												detail: "Income, balance sheet and cash flow",
											},
											{
												title: "BIR form preparation",
												detail: "Prepare supported forms for review",
											},
										].map(record => (
											<div className={styles.record} key={record.title}>
												<span className={styles.documentIcon}>
													<PreviewIcon kind="chart" />
												</span>
												<div>
													<strong>{record.title}</strong>
													<span>{record.detail}</span>
												</div>
												<span className={styles.recordArrow} aria-hidden="true">
													↗
												</span>
											</div>
										))}
										<div className={styles.panelNote}>
											Prepare <span>→</span> Review <span>→</span> Export
										</div>
									</div>
								)}
							</div>
						</div>
						<DocumentContext />
					</div>
				</div>
			</div>
			<figcaption>
				<span className={styles.captionDot} aria-hidden="true" />
				Invoicing, accounting, and reporting. In one place.
				<span className={styles.captionHint}>Select a tab to explore the sample workspace.</span>
			</figcaption>
		</figure>
	)
}
