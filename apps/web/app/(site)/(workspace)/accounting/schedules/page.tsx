import { Suspense } from "react"
import { redirect } from "next/navigation"

import { getSession } from "@/services/better-auth/auth-server"
import { SCHEDULES_PAGE } from "@/features/accounting-fmis/financial-pages"
import { SupportingSchedulesWorkspace } from "@/features/trial-balance/components/supporting-schedules-workspace"

import { StaticAccountingRecordPage } from "../components/static-accounting-record-page"

export default async function SchedulesPage() {
	if (!(await getSession())) redirect("/login")
	return (
		<Suspense fallback={<p role="status">Loading schedules…</p>}>
			<SupportingSchedulesWorkspace
				tracker={<StaticAccountingRecordPage module={SCHEDULES_PAGE} />}
			/>
		</Suspense>
	)
}
