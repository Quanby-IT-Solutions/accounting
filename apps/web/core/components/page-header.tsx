interface PageHeaderProps {
	title: string
	description?: string
	children?: React.ReactNode
}

export function PageHeader({ title, description, children }: PageHeaderProps) {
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
					<h1 className="text-foreground text-3xl font-bold tracking-tight md:text-4xl">{title}</h1>
					{description && (
						<p className="text-muted-foreground max-w-4xl text-sm md:text-base">{description}</p>
					)}
				</div>
				{children && <div className="shrink-0">{children}</div>}
			</div>
		</div>
	)
}
