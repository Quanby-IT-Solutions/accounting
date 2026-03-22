"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { GamReportWorkbench } from "@/features/gam/components/gam-report-workbench"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { newReportConfigs } from "@/features/gam/config/new-report-config"
import { authClient } from "@/services/better-auth/auth-client"

function extractRole(user: unknown): string | null {
	if (!user || typeof user !== "object" || !("role" in user)) return null
	const role = (user as { role?: unknown }).role
	return typeof role === "string" ? role : null
}

export default function Page() {
	const { data: session, isPending } = authClient.useSession()
	const role = extractRole(session?.user)
	const config = newReportConfigs["iirup"]

	if (isPending) {
		return (
			<PsmsModulePage title={config.title} description={config.description}>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (role !== "inspection" && role !== "superadmin") {
		return (
			<PsmsModulePage title={config.title} description={config.description}>
				<div className="rounded-lg border bg-white p-8 text-sm text-muted-foreground">
					Only `inspection` and `superadmin` accounts can create IIRUP reports.
				</div>
			</PsmsModulePage>
		)
	}

	return <GamReportWorkbench {...config} />
}
