"use client"

type WorkflowRibbonProps = {
	title: string
	description: string
	steps: string[]
	footerNote?: string
}

export function WorkflowRibbon({ title, description, steps, footerNote }: WorkflowRibbonProps) {
	return (
		<div className="dark:from-card dark:via-muted/35 rounded-2xl border bg-gradient-to-r from-white via-slate-50 to-emerald-50/50 p-4 shadow-sm dark:to-emerald-950/50">
			<div className="mb-4">
				<p className="dark:text-foreground text-sm font-semibold text-slate-900">{title}</p>
				<p className="text-muted-foreground mt-1 text-xs">{description}</p>
			</div>
			<div className="grid gap-3 lg:grid-cols-7">
				{steps.map((step, index) => (
					<div
						key={`${title}-${index + 1}`}
						className="bg-background relative rounded-xl border p-3"
					>
						<div className="bg-primary/10 text-primary mb-2 inline-flex h-6 min-w-6 items-center justify-center rounded-full px-2 text-[11px] font-semibold">
							{index + 1}
						</div>
						<p className="dark:text-foreground text-sm font-medium text-slate-800">{step}</p>
					</div>
				))}
			</div>
			{footerNote ? <p className="text-muted-foreground mt-3 text-xs">{footerNote}</p> : null}
		</div>
	)
}
