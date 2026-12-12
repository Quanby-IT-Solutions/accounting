import { redirect } from "next/navigation"

import { getSession } from "@/services/better-auth/auth-server"
import { PAYROLL_PAGE } from "@/features/accounting-fmis/financial-pages"
import { PayrollWorkspace } from "@/features/payroll/components/payroll-workspace"

import { StaticAccountingRecordPage } from "../components/static-accounting-record-page"

export default async function PayrollPage({
	searchParams,
}: {
	searchParams: Promise<{ view?: string }>
}) {
	const session = await getSession()
	if (!session) redirect("/login")
	if ((await searchParams).view === "legacy")
		return <StaticAccountingRecordPage module={PAYROLL_PAGE} />
	return <PayrollWorkspace actorId={session.user.id} />
}
