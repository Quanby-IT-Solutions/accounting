"use client"

import { useMemo } from "react"
import { useRouter } from "next/navigation"
import {
	Alert02Icon,
	Building,
	ChartLineData01Icon,
	TaskDone01Icon,
	TimeQuarterPassIcon,
	UserIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard } from "@/features/gam/components/module-primitives"
import { useDashboardRoleSnapshotQuery } from "@/features/dashboard/api/use-dashboard-snapshot"
import { authClient } from "@/services/better-auth/auth-client"
import type { V1Inputs } from "@/services/orpc/contract-types"

type DashboardRole = V1Inputs["dashboard"]["roleSnapshot"]["role"]

const roleTitleMap: Record<DashboardRole, string> = {
	enduser: "End User Dashboard",
	supply: "Supply Dashboard",
	inspection: "Inspection Dashboard",
	accounting: "Accounting Dashboard",
	superadmin: "Superadmin Dashboard",
}

const roleDescriptionMap: Record<DashboardRole, string> = {
	enduser: "Track your requests, issued items, and item lifecycle actions.",
	supply: "Monitor requisitions, issuance workload, returns, and stock risk.",
	inspection: "Manage inspection queues and disposal decisions.",
	accounting: "Review depreciation, reconciliation, and period-close readiness.",
	superadmin: "Review operational health, approval bottlenecks, and activity volume.",
}

function extractRole(user: unknown): DashboardRole | null {
	if (!user || typeof user !== "object" || !("role" in user)) return null
	const value = (user as { role?: unknown }).role
	if (
		value === "enduser" ||
		value === "supply" ||
		value === "inspection" ||
		value === "accounting" ||
		value === "superadmin"
	) {
		return value
	}
	return null
}

function roleIcon(role: DashboardRole) {
	if (role === "enduser") return <HugeiconsIcon icon={UserIcon} className="size-5" />
	if (role === "supply") return <HugeiconsIcon icon={Building} className="size-5" />
	if (role === "inspection") return <HugeiconsIcon icon={TaskDone01Icon} className="size-5" />
	if (role === "accounting") return <HugeiconsIcon icon={ChartLineData01Icon} className="size-5" />
	return <HugeiconsIcon icon={Alert02Icon} className="size-5" />
}

function metricIntentClass(intent?: "neutral" | "good" | "warn" | "danger") {
	if (intent === "good") return "text-emerald-700 dark:text-emerald-300"
	if (intent === "warn") return "text-amber-700 dark:text-amber-300"
	if (intent === "danger") return "text-rose-700 dark:text-rose-300"
	return ""
}

export function RoleDashboard({ forcedRole }: { forcedRole?: DashboardRole }) {
	const router = useRouter()
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const sessionRole = extractRole(session?.user)
	const activeRole = forcedRole ?? sessionRole ?? "enduser"
	const snapshotQuery = useDashboardRoleSnapshotQuery(activeRole, !isSessionLoading)

	const roleLabel = roleTitleMap[activeRole]
	const roleDescription = roleDescriptionMap[activeRole]
	const generatedLabel = useMemo(() => {
		const value = snapshotQuery.data?.generatedAt
		if (!value) return null
		try {
			return new Date(value).toLocaleString("en-PH", {
				year: "numeric",
				month: "short",
				day: "2-digit",
				hour: "2-digit",
				minute: "2-digit",
			})
		} catch {
			return value
		}
	}, [snapshotQuery.data?.generatedAt])

	if (isSessionLoading || snapshotQuery.isLoading) {
		return (
			<PsmsModulePage title={roleLabel} description={roleDescription}>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (snapshotQuery.error) {
		return (
			<PsmsModulePage title={roleLabel} description={roleDescription}>
				<div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
					Failed to load dashboard snapshot: {snapshotQuery.error.message}
				</div>
			</PsmsModulePage>
		)
	}

	const snapshot = snapshotQuery.data

	return (
		<PsmsModulePage title={roleLabel} description={roleDescription}>
			<div className="space-y-4">
				<div className="flex items-center justify-between rounded-lg border bg-white p-3">
					<div className="flex items-center gap-2 text-sm text-muted-foreground">
						{roleIcon(activeRole)}
						<span>Role: {activeRole}</span>
					</div>
					{generatedLabel && (
						<Badge variant="outline" className="text-xs">
							Updated {generatedLabel}
						</Badge>
					)}
				</div>

				<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
					{(snapshot?.kpis ?? []).map(kpi => (
						<ModuleMetricCard
							key={kpi.key}
							label={kpi.label}
							value={<span className={metricIntentClass(kpi.intent)}>{String(kpi.value)}</span>}
							icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
						/>
					))}
				</div>

				<div className="rounded-lg border bg-white p-4">
					<div className="mb-3 flex items-center justify-between">
						<h3 className="text-sm font-semibold">Priority Queues</h3>
						<p className="text-xs text-muted-foreground">
							{snapshot?.queues?.length ?? 0} active queue(s)
						</p>
					</div>

					{(snapshot?.queues?.length ?? 0) === 0 ? (
						<div className="rounded-md border border-dashed px-4 py-5 text-sm text-muted-foreground">
							No pending queue items for this role.
						</div>
					) : (
						<div className="space-y-2">
							{snapshot?.queues.map(queue => (
								<div key={queue.key} className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
									<div>
										<p className="text-sm font-semibold">{queue.title}</p>
										<p className="text-xs text-muted-foreground">
											{queue.description ?? "Open this queue for details."}
										</p>
									</div>
									<div className="flex items-center gap-2">
										<Badge>{queue.count}</Badge>
										<Button
											size="sm"
											variant="outline"
											onClick={() => router.push(queue.href as never)}
										>
											Open
										</Button>
									</div>
								</div>
							))}
						</div>
					)}
				</div>
			</div>
		</PsmsModulePage>
	)
}
