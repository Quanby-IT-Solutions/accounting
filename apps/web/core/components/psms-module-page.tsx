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
		<div className="flex flex-1 flex-col gap-4 p-4 pt-0">
			<PageHeader title={title} description={description}>
				{headerChildren}
			</PageHeader>
			<div className="min-h-[100vh] flex-1 rounded-xl bg-muted/50 p-6 md:min-h-min">
				{children ?? (
					<p className="text-sm text-muted-foreground">
						This module is ready for your {title.toLowerCase()} implementation.
					</p>
				)}
			</div>
		</div>
	)
}
