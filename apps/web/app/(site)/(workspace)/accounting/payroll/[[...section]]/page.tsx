import { redirect } from "next/navigation"
import { z } from "zod"

import { getSession } from "@/services/better-auth/auth-server"
import { PAYROLL_PAGE } from "@/features/accounting-fmis/financial-pages"
import { PayrollWorkspace } from "@/features/payroll/components/payroll-workspace"
import { PayrollPlanningWorkspace } from "@/features/payroll/payroll-workspace"

import { StaticAccountingRecordPage } from "../../components/static-accounting-record-page"

const plannedPeriodSchema = z.object({ start: z.iso.date(), end: z.iso.date() })

export default async function PayrollPage({
	params,
	searchParams,
}: {
	params: Promise<{ section?: string[] }>
	searchParams: Promise<{ view?: string; periodStart?: string; periodEnd?: string }>
}) {
	const [{ section = [] }, query, session] = await Promise.all([params, searchParams, getSession()])
	if (!session) redirect("/login")
	if (!section.length && query.view === "legacy")
		return <StaticAccountingRecordPage module={PAYROLL_PAGE} />
	if (section[0] === "runs" && section.length === 2 && section[1])
		redirect(`/accounting/payroll/planning/${encodeURIComponent(section[1])}`)
	if (section.length === 0 || (section.length === 1 && section[0] === "runs")) {
		const period = plannedPeriodSchema.safeParse({ start: query.periodStart, end: query.periodEnd })
		const plannedPeriod =
			period.success && period.data.start <= period.data.end ? period.data : undefined
		return (
			<PayrollWorkspace
				key={plannedPeriod ? `${plannedPeriod.start}/${plannedPeriod.end}` : undefined}
				actorId={session.user.id}
				plannedPeriod={plannedPeriod}
			/>
		)
	}
	return <PayrollPlanningWorkspace section={section} />
}
