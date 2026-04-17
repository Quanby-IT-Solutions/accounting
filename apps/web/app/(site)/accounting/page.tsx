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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/core/components/ui/card"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard } from "@/features/gam/components/module-primitives"
import {
	ACCOUNTING_MODULES,
	getAccountingModulesByCategory,
} from "@/features/accounting-fmis/accounting-modules"

export default function AccountingPage() {
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const groupedModules = getAccountingModulesByCategory()

	if (isPending) {
		return (
			<PsmsModulePage
				title="Accounting FMIS Workspace"
				description="TOR-aligned accounting, treasury, reporting, governance, and collections modules consolidated into one FMIS workspace."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessAnyCapability(currentRole, ["workspace.accounting"])) {
		return (
			<PsmsModulePage
				title="Accounting FMIS Workspace"
				description="TOR-aligned accounting, treasury, reporting, governance, and collections modules consolidated into one FMIS workspace."
			>
				<div className="rounded-lg border bg-white p-8 text-sm text-muted-foreground">
					Only accounting-designated finance roles and system administrators can access the Accounting FMIS workspace.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Accounting FMIS Workspace"
			description="TOR-aligned accounting, treasury, reporting, governance, and collections modules consolidated into one FMIS workspace."
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant="default">{ACCOUNTING_MODULES.length} TOR Modules</Badge>
					<Button variant="outline" render={<Link href={"/reports/compile-reports" as Route} />}>
						Open Existing Reports
					</Button>
				</div>
			}
		>
			<div className="flex flex-col gap-5">
				<div className="psms-stats-grid grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="TOR Modules"
						value={ACCOUNTING_MODULES.length}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="New Workspaces"
						value={ACCOUNTING_MODULES.filter(module => module.coverage === "new").length}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Hybrid Modules"
						value={ACCOUNTING_MODULES.filter(module => module.coverage === "hybrid").length}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Linked Existing"
						value={ACCOUNTING_MODULES.filter(module => module.coverage === "linked").length}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
				</div>

				{groupedModules.map(([category, modules]) => (
					<div key={category} className="rounded-lg border bg-white p-4">
						<div className="flex items-center justify-between">
							<h2 className="text-xl font-semibold tracking-tight">{category}</h2>
							<Badge variant="outline">{modules.length} modules</Badge>
						</div>
						<div className="mt-4 grid gap-4 xl:grid-cols-2">
							{modules.map(module => (
								<Card key={module.slug} className="border-border/70">
									<CardHeader className="space-y-3">
										<div className="flex flex-wrap items-center gap-2">
											<CardTitle>{module.title}</CardTitle>
											<Badge
												variant={
													module.coverage === "linked"
														? "secondary"
														: module.coverage === "hybrid"
															? "default"
															: "outline"
												}
											>
												{module.coverage === "linked"
													? "Linked"
													: module.coverage === "hybrid"
														? "Hybrid"
														: "New"}
											</Badge>
										</div>
										<CardDescription>{module.description}</CardDescription>
									</CardHeader>
									<CardContent className="space-y-4">
										<div className="flex flex-wrap gap-2">
											{module.capabilities.map(capability => (
												<Badge key={capability} variant="outline">
													{capability}
												</Badge>
											))}
										</div>
										<div className="flex flex-wrap gap-2">
											<Button
												render={<Link href={`/accounting/${module.slug}` as Route} />}
											>
												Open Module
											</Button>
											{module.linkedPages[0] && (
												<Button
													variant="outline"
													render={<Link href={module.linkedPages[0].href as Route} />}
												>
													Open Connected Page
												</Button>
											)}
										</div>
									</CardContent>
								</Card>
							))}
						</div>
					</div>
				))}
			</div>
		</PsmsModulePage>
	)
}
