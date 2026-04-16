import Link from "next/link"
import type { Route } from "next"
import {
	CheckmarkCircle02Icon,
	File01Icon,
	NoteIcon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { ModuleMetricCard } from "@/features/gam/components/module-primitives"
import { FINANCE_MODULES } from "@/features/finance-core/finance-config"

export default function Page() {
	return (
		<PsmsModulePage
			title="LGU Financial Management"
			description="Finance-core hub for budgeting, releases, collections, expenditures, and audit tracking."
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant="default">{FINANCE_MODULES.length} Finance-Core Modules</Badge>
					<Button variant="outline" render={<Link href={"/reports/compile-reports" as Route} />}>
						Open Reports Workbench
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Modules"
						value={FINANCE_MODULES.length}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Budgeting"
						value={FINANCE_MODULES.filter(module => module.slug.includes("budget")).length}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Execution"
						value={FINANCE_MODULES.filter(module => !module.slug.includes("budget")).length}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Normalized API"
						value={FINANCE_MODULES.length}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
				</div>

				<div className="rounded-lg border bg-white p-4">
					<div className="mb-4 flex items-center justify-between gap-3">
						<div>
							<h3 className="text-sm font-semibold text-foreground">Finance-Core Modules</h3>
							<p className="text-xs text-muted-foreground">
								Open the dedicated document workspace for each finance-core TOR domain.
							</p>
						</div>
						<Badge variant="outline">Dedicated header/detail modules</Badge>
					</div>

					<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
						{FINANCE_MODULES.map(module => (
							<Link
								key={module.slug}
								href={`/lgu/fms/${module.slug}` as Route}
								className="rounded-2xl border bg-white p-5 transition hover:-translate-y-0.5 hover:bg-slate-50 hover:shadow-md"
							>
								<p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">{module.prefix}</p>
								<h3 className="mt-3 text-lg font-semibold text-slate-900">{module.title}</h3>
								<p className="mt-2 text-sm text-slate-600">{module.description}</p>
							</Link>
						))}
					</div>
				</div>
			</div>
		</PsmsModulePage>
	)
}
