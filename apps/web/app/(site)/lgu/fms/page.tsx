"use client"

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
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard } from "@/features/gam/components/module-primitives"
import { FINANCE_MODULES } from "@/features/finance-core/finance-config"
import { WorkflowRibbon } from "@/features/lgu/components/workflow-ribbon"

export default function Page() {
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)

	if (isPending) {
		return (
			<PsmsModulePage
				title="LGU Financial Management"
				description="Finance-core hub for budgeting, releases, collections, expenditures, and audit tracking."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessAnyCapability(currentRole, ["workspace.finance_core"])) {
		return (
			<PsmsModulePage
				title="LGU Financial Management"
				description="Finance-core hub for budgeting, releases, collections, expenditures, and audit tracking."
			>
				<div className="rounded-lg border bg-white p-8 text-sm text-muted-foreground">
					Only finance-core roles and system administrators can access this LGU FMS workspace.
				</div>
			</PsmsModulePage>
		)
	}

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
				<WorkflowRibbon
					title="LGU Financial Management System Workflow"
					description="The FMS stays inside this workspace as a status flow, while records move through transactional states such as Draft, For Review, Approved, Released, and Audited."
					steps={[
						"Budget Planning and Preparation",
						"Budget Allocation",
						"Fund Release and Disbursement",
						"Revenue Collection",
						"Monitoring and Reporting",
						"Audit and Reconciliation",
						"Year-End Closing and Audit",
					]}
					footerNote="Record Keeping is handled as archived document history and is not exposed as a separate sidebar module."
				/>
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
