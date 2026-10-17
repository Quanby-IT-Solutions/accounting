import type { ReactNode } from "react"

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
		<div
			data-page-enter-item=""
			data-page-enter-role="header"
			className="psms-page-header flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"
		>
			<div className="min-w-0 space-y-1">
				<h1 className="text-foreground text-2xl font-semibold tracking-tight">{title}</h1>
				{description && (
					<p className="text-muted-foreground max-w-3xl text-sm leading-relaxed">{description}</p>
				)}
			</div>
			{children ? (
				<div className="flex shrink-0 flex-wrap items-center gap-2">{children}</div>
			) : null}
		</div>
	)
}
