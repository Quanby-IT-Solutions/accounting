import { PageHeader } from "@/core/components/page-header"
import type { ReactNode } from "react"

export function PsmsModulePage({
	title,
	description,
	children,
	headerChildren,
}: {
	title: string
	description: string
	children?: ReactNode
	headerChildren?: ReactNode
}) {
	return (
		<div className="psms-module-page flex flex-1 flex-col gap-5 px-4 pb-6 pt-2 md:px-6 md:pb-7 lg:px-7">
			<PageHeader title={title} description={description}>
				{headerChildren}
			</PageHeader>
			<div className="psms-module-surface min-h-[calc(100vh-7.5rem)] flex-1 md:min-h-min">
				{children ?? (
					<p className="text-sm text-muted-foreground">
						This module is ready for your {title.toLowerCase()} implementation.
					</p>
				)}
			</div>
		</div>
	)
}
