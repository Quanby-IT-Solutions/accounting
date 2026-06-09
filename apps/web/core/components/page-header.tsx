import { Fragment, type ReactNode } from "react"
import type { Route } from "next"
import Link from "next/link"

import {
	Breadcrumb,
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
	BreadcrumbSeparator,
} from "@/core/components/ui/breadcrumb"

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

export function PageHeader({ title, description, breadcrumbs, children }: PageHeaderProps) {
	return (
		<div
			data-page-enter-item=""
			data-page-enter-role="header"
			className="psms-page-header border-border/80 from-card via-card to-muted/60 relative overflow-hidden rounded-2xl border bg-gradient-to-br px-4 py-4 md:px-5 md:py-5"
		>
			<div className="bg-primary/15 dark:bg-primary/20 pointer-events-none absolute -top-16 -right-16 h-44 w-44 rounded-full blur-3xl" />
			<div className="bg-secondary/45 dark:bg-secondary/25 pointer-events-none absolute -bottom-14 -left-16 h-36 w-36 rounded-full blur-3xl" />
			<div className="relative flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
				<div className="space-y-1.5">
					{breadcrumbs?.length ? (
						<Breadcrumb className="mb-3">
							<BreadcrumbList className="text-xs">
								{breadcrumbs.map((breadcrumb, index) => {
									const isLast = index === breadcrumbs.length - 1

									return (
										<Fragment key={`${breadcrumb.label}-${index}`}>
											<BreadcrumbItem>
												{breadcrumb.href && !isLast ? (
													<BreadcrumbLink render={<Link href={breadcrumb.href as Route} />}>
														{breadcrumb.label}
													</BreadcrumbLink>
												) : (
													<BreadcrumbPage>{breadcrumb.label}</BreadcrumbPage>
												)}
											</BreadcrumbItem>
											{!isLast ? <BreadcrumbSeparator /> : null}
										</Fragment>
									)
								})}
							</BreadcrumbList>
						</Breadcrumb>
					) : null}
					<h1 className="text-foreground text-3xl font-bold tracking-tight md:text-4xl">{title}</h1>
					{description && (
						<p className="text-muted-foreground max-w-4xl text-sm md:text-base">{description}</p>
					)}
				</div>
				<div className="shrink-0">{children}</div>
			</div>
		</div>
	)
}
