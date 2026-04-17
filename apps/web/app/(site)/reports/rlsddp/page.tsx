"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { extractAppRoleOrDefault } from "@/core/lib/app-access"
import { canAccessRouteUrl } from "@/core/lib/route-access"
import { GamReportWorkbench } from "@/features/gam/components/gam-report-workbench"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { newReportConfigs } from "@/features/gam/config/new-report-config"
import { authClient } from "@/services/better-auth/auth-client"

export default function Page() {
	const { data: session, isPending } = authClient.useSession()
	const role = extractAppRoleOrDefault(session?.user)
	const config = newReportConfigs["rlsddp"]

	if (isPending) {
		return (
			<PsmsModulePage title={config.title} description={config.description}>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canAccessRouteUrl(role, "/reports/rlsddp")) {
		return (
			<PsmsModulePage title={config.title} description={config.description}>
				<div className="rounded-lg border bg-white p-8 text-sm text-muted-foreground">
					Only supply-property and system-admin accounts can create RLSDDP reports.
				</div>
			</PsmsModulePage>
		)
	}

	return <GamReportWorkbench {...config} />
}
