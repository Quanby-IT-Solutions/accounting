"use client"

import type { ReactNode } from "react"

import type { CompanyBiDataset, CompanyBiWidget } from "@repo/contracts/company-bi"

import { Badge } from "@/core/components/ui/badge"
import { Card, CardContent, CardHeader } from "@/core/components/ui/card"

import { BiWidgetView, type BiRecordSelection } from "./bi-widget-view"
import styles from "./company-bi-dashboard.module.css"

export function BiOverview({
	heading = "Financial overview",
	widgets,
	children,
	datasets,
	loading,
	onRecords,
}: {
	heading?: string
	widgets: CompanyBiWidget[]
	children?: ReactNode
	datasets: CompanyBiDataset[]
	loading: boolean
	onRecords: (selection: BiRecordSelection) => void
}) {
	return (
		<section className={styles.overview} aria-labelledby="bi-overview-heading">
			<div className={styles.sectionHeading}>
				<div>
					<h2 id="bi-overview-heading">{heading}</h2>
					<p>Select an amount to explore its source records.</p>
				</div>
				<Badge variant="outline">PHP</Badge>
			</div>
			{widgets.length > 0 && (
				<div className={styles.overviewGrid}>
					{widgets.map(widget => {
						const dataset = datasets.find(item => item.key === widget.datasetKey)
						const current = widget.datasetKey === "receivables" || widget.datasetKey === "payables"
						return (
							<Card
								key={widget.id}
								className={styles.overviewCard}
								data-overview-source={widget.datasetKey}
								data-highlight={widget.datasetKey === "profit" || undefined}
							>
								<CardHeader className={styles.overviewCardHeader}>
									<h3>{widget.title}</h3>
									<Badge variant="secondary" className={styles.overviewBasis}>
										{current ? "Current balance" : "Selected period"}
									</Badge>
								</CardHeader>
								<CardContent className={styles.overviewCardContent}>
									<BiWidgetView
										widget={widget}
										dataset={dataset}
										loading={loading}
										onRecords={onRecords}
									/>
								</CardContent>
							</Card>
						)
					})}
				</div>
			)}
			{children && <div className={styles.overviewSaved}>{children}</div>}
		</section>
	)
}
