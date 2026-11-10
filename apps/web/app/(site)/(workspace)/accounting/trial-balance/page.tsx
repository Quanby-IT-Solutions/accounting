"use client"

import { Suspense } from "react"

import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { TrialBalanceWorkspace } from "@/features/trial-balance/components/trial-balance-workspace"

export default function TrialBalancePage() {
	return (
		<Suspense fallback={<ModuleLoadingSkeleton contentOnly={false} />}>
			<TrialBalanceWorkspace />
		</Suspense>
	)
}
