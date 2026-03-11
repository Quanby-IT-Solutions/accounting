interface PageHeaderProps {
	title: string
	description?: string
	children?: React.ReactNode
}

export function PageHeader({ title, description, children }: PageHeaderProps) {
	return (
		<div className="psms-page-header relative overflow-hidden rounded-2xl border border-border/80 bg-gradient-to-br from-card via-card to-muted/60 px-4 py-4 md:px-5 md:py-5">
			<div className="pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full bg-primary/15 blur-3xl dark:bg-primary/20" />
			<div className="pointer-events-none absolute -bottom-14 -left-16 h-36 w-36 rounded-full bg-secondary/45 blur-3xl dark:bg-secondary/25" />
			<div className="relative flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
				<div className="space-y-1.5">
					<h1 className="text-3xl font-bold tracking-tight text-foreground md:text-4xl">{title}</h1>
					{description && <p className="max-w-4xl text-sm text-muted-foreground md:text-base">{description}</p>}
				</div>
				{children && <div className="shrink-0">{children}</div>}
			</div>
		</div>
	)
}
