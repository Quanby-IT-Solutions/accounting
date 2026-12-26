import Link from "next/link"

import {
	coreRequirements,
	coverageConditions,
	downloadableGuides,
	industryGroups,
	marketplaceInvoiceTable,
	regulatoryReferences,
	resourceGuideCopy,
	resourceGuideDeadline,
	resourceGuideDisclaimer,
	resourceGuideQuestions,
	salesClassifications,
} from "./marketing-resource-guide-content"
import styles from "./marketing-resource-guide.module.css"

export function ResourceGuidePage() {
	return (
		<div className="marketing-container marketing-page">
			<header className={styles.heading}>
				<p className="marketing-eyebrow">{resourceGuideCopy.eyebrow}</p>
				<h1 className="marketing-title">{resourceGuideCopy.title}</h1>
				<p className="marketing-lead">{resourceGuideCopy.description}</p>
			</header>

			<section className={styles.deadline} aria-labelledby="guide-deadline">
				<p className={styles.deadlineLabel} id="guide-deadline">
					BIR e-invoicing deadline
				</p>
				<p className={styles.deadlineDate}>{resourceGuideDeadline.date}</p>
				{resourceGuideDeadline.lines.map(line => (
					<p key={line}>{line}</p>
				))}
			</section>

			<section className={styles.downloads} aria-labelledby="guide-downloads">
				<h2 id="guide-downloads">Downloadable Guides (PDF)</h2>
				<ul className={styles.downloadGrid}>
					{downloadableGuides.map(guide => (
						<li className={`marketing-card ${styles.downloadCard}`} key={guide.href}>
							<div className={styles.downloadIcon} aria-hidden="true">
								PDF
							</div>
							<div className={styles.downloadCopy}>
								<h3>{guide.title}</h3>
								<p>{guide.description}</p>
								<p className={styles.downloadMeta}>{guide.meta}</p>
								<div className={styles.downloadActions}>
									<a className="marketing-button" href={guide.href} download={guide.filename}>
										Download PDF
									</a>
									<a
										className="marketing-button marketing-button-outline"
										href={guide.href}
										target="_blank"
										rel="noopener noreferrer"
									>
										View in browser
									</a>
								</div>
							</div>
						</li>
					))}
				</ul>
			</section>

			<section className={styles.section} aria-labelledby="guide-questions">
				<h2 id="guide-questions">Three questions for every organization</h2>
				<ul className={styles.grid3}>
					{resourceGuideQuestions.map(question => (
						<li className="marketing-card" key={question.title}>
							<h3>{question.title}</h3>
							<p>{question.description}</p>
						</li>
					))}
				</ul>
			</section>

			<section className={styles.section} aria-labelledby="guide-coverage">
				<h2 id="guide-coverage">Who is required to comply?</h2>
				<p>Coverage depends on the taxpayer, not simply the industry.</p>
				<p>The current mandate covers non-micro taxpayers that meet any of these conditions:</p>
				<ul className={styles.list}>
					{coverageConditions.map(condition => (
						<li key={condition}>{condition}</li>
					))}
				</ul>
				<h3>Annual gross sales classifications (RR No. 8-2024)</h3>
				<div className={styles.tableWrap}>
					<table className={styles.table}>
						<thead>
							<tr>
								<th scope="col">Classification</th>
								<th scope="col">Annual gross sales</th>
								<th scope="col">E-invoicing</th>
							</tr>
						</thead>
						<tbody>
							{salesClassifications.map(row => (
								<tr key={row.size}>
									<th scope="row">{row.size}</th>
									<td>{row.sales}</td>
									<td>{row.status}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
				<p className={styles.note}>
					Annual gross sales, net of VAT where applicable. Confirm actual BIR classification;
					reclassification may not end an existing obligation.
				</p>
				<div className={styles.grid2}>
					<div className="marketing-card">
						<h3>Who may be in a later phase?</h3>
						<p>
							Exporters, certain incentive-availing registered businesses and users of point-of-sale
							systems alone that are not otherwise covered await separate BIR rules. Existing sales
							reporting duties continue.
						</p>
					</div>
					<div className="marketing-card">
						<h3>Branches and existing pilot taxpayers</h3>
						<p>
							If the taxpayer is covered, its head office and registered branches are included.
							Existing e-invoicing pilot taxpayers must continue complying; the extension is not a
							suspension.
						</p>
					</div>
				</div>
			</section>

			<section className={styles.section} aria-labelledby="guide-requirements">
				<h2 id="guide-requirements">What your organization must do</h2>
				<p>A short checklist for every covered taxpayer.</p>
				<ol className={styles.steps}>
					{coreRequirements.map((step, index) => (
						<li className="marketing-card" key={step.title}>
							<span className={styles.stepNumber} aria-hidden="true">
								{index + 1}
							</span>
							<div>
								<h3>{step.title}</h3>
								<p>{step.description}</p>
							</div>
						</li>
					))}
				</ol>
				<p className={styles.note}>
					Basis: RMC No. 98-2026, RMC No. 123-2026, RMC No. 110-2026 and RR No. 7-2024.
				</p>
				<div className={styles.grid2}>
					<div className="marketing-card">
						<h3>Remember the basics</h3>
						<p>
							A payment receipt or PDF by itself is not a compliant e-invoice. Do not overwrite an
							issued invoice; document corrections through authorized adjustments and keep a
							compliant fallback for outages.
						</p>
					</div>
					<div className="marketing-card">
						<h3>Withholding tax, where applicable</h3>
						<p>
							Show applicable creditable withholding tax separately from the full sale. Update
							covered systems by April 30, 2027; other existing cash register/point-of-sale systems
							and invoicing systems not subject to the mandate have a separate March 31, 2027 update
							deadline, subject to later BIR rules (RR No. 6-2026, RMC No. 112-2026).
						</p>
					</div>
				</div>
				<p>
					Assign a finance/compliance lead and ask IT to confirm the system can meet the required
					approval, issuance and reporting steps. An accredited provider does not replace your own
					permits.
				</p>
			</section>

			<section className={styles.section} aria-labelledby="guide-industries">
				<h2 id="guide-industries">Compliance by industry</h2>
				<nav aria-label="Industry groups" className={styles.jump}>
					{industryGroups.map(group => (
						<a key={group.id} href={`#${group.id}`} className="marketing-link">
							{group.title}
						</a>
					))}
				</nav>
				{industryGroups.map(group => (
					<div className={styles.group} id={group.id} key={group.id}>
						<h3 className={styles.groupTitle}>{group.title}</h3>
						{group.intro && <p>{group.intro}</p>}
						<div className={styles.entries}>
							{group.entries.map(entry => (
								<article className="marketing-card" key={entry.name}>
									<h4>{entry.name}</h4>
									{entry.examples && <p className={styles.examples}>{entry.examples}</p>}
									<dl className={styles.details}>
										<dt>When covered</dt>
										<dd>{entry.covered}</dd>
										<dt>What to invoice</dt>
										<dd>{entry.invoice}</dd>
										<dt>What to do</dt>
										<dd>
											<ul className={styles.list}>
												{entry.actions.map(action => (
													<li key={action}>{action}</li>
												))}
											</ul>
										</dd>
									</dl>
									{group.id === "online-marketplaces" && (
										<div className={styles.tableWrap}>
											<table className={styles.table}>
												<caption>Who issues the invoice?</caption>
												<thead>
													<tr>
														<th scope="col">Sale</th>
														<th scope="col">Who invoices whom</th>
													</tr>
												</thead>
												<tbody>
													{marketplaceInvoiceTable.map(row => (
														<tr key={row.sale}>
															<td>{row.sale}</td>
															<td>{row.issuer}</td>
														</tr>
													))}
												</tbody>
											</table>
										</div>
									)}
								</article>
							))}
						</div>
						{group.notes?.map(note => (
							<p className={styles.callout} key={note}>
								{note}
							</p>
						))}
					</div>
				))}
			</section>

			<section className={styles.section} aria-labelledby="guide-references">
				<h2 id="guide-references">Regulatory references</h2>
				<ul className={styles.references}>
					{regulatoryReferences.map(reference => (
						<li key={reference}>{reference}</li>
					))}
				</ul>
			</section>

			<p className={styles.disclaimer}>{resourceGuideDisclaimer}</p>

			<div className={styles.actions}>
				<Link href="/register" className="marketing-button">
					Create an account
				</Link>
				<Link
					href="/articles/who-must-comply-e-invoicing-deadline"
					className="marketing-button marketing-button-outline"
				>
					Who must comply and by when
				</Link>
			</div>
		</div>
	)
}
