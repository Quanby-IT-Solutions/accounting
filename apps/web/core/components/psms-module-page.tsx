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
			<div className="psms-module-surface relative min-h-[calc(100vh-7.5rem)] flex-1 overflow-hidden rounded-[1.35rem] border border-border/80 bg-card/85 p-4 shadow-[0_18px_48px_-28px_rgba(20,26,78,0.35)] md:min-h-min md:p-6 lg:p-7 dark:shadow-[0_20px_48px_-30px_rgba(0,0,0,0.75)]">
				<div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-primary/[0.05] to-transparent dark:from-primary/[0.08]" />
				<div className="pointer-events-none absolute -right-28 top-12 h-56 w-56 rounded-full bg-primary/[0.08] blur-3xl dark:bg-primary/[0.12]" />
				<div className="pointer-events-none absolute -bottom-16 -left-20 h-52 w-52 rounded-full bg-secondary/[0.2] blur-3xl dark:bg-secondary/[0.1]" />
				<div className="relative z-10">
					{children ?? (
						<p className="text-sm text-muted-foreground">
							This module is ready for your {title.toLowerCase()} implementation.
						</p>
					)}
				</div>
			</div>
		</div>
	)
}
