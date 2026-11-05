import type { ReactNode } from "react"

import { PageHeader, type PageBreadcrumb } from "@/core/components/page-header"

export function PsmsModulePage({
	title,
	description,
	breadcrumbs,
	children,
	headerChildren,
}: {
	title: string
	description: string
	breadcrumbs?: PageBreadcrumb[]
	children?: ReactNode
	headerChildren?: ReactNode
}) {
	return (
		<div
			data-page-enter-scope="module"
			className="psms-module-page mx-auto flex w-full max-w-[1760px] min-w-0 flex-1 flex-col gap-6 px-4 py-6 md:px-6 lg:px-8"
		>
			<PageHeader title={title} description={description} breadcrumbs={breadcrumbs}>
				{headerChildren}
			</PageHeader>
			<div
				data-page-enter-item=""
				data-page-enter-role="surface"
				className="psms-module-surface min-h-[calc(100vh-7.5rem)] min-w-0 flex-1 md:min-h-min"
			>
				{children ?? (
					<p className="text-muted-foreground text-sm">
						This module is ready for your {title.toLowerCase()} implementation.
					</p>
				)}
			</div>
		</div>
	)
}
