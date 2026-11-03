import type { ReactNode } from "react"

import styles from "./page-header.module.css"

export type PageBreadcrumb = {
	label: string
	href?: string
}

interface PageHeaderProps {
	title: string
	description?: string
	breadcrumbs?: PageBreadcrumb[]
	children?: ReactNode
}

export function PageHeader({ title, description, children }: PageHeaderProps) {
	return (
		<header
			data-page-enter-item=""
			data-page-enter-role="header"
			className={`psms-page-header ${styles.header}`}
		>
			<div className={styles.copy}>
				<h1 className={styles.title}>{title}</h1>
				{description && <p className={styles.description}>{description}</p>}
			</div>
			{children ? <div className={styles.actions}>{children}</div> : null}
		</header>
	)
}
