import { redirect } from "next/navigation"

import { getSession } from "@/services/better-auth/auth-server"
import { SCHEDULES_PAGE } from "@/features/accounting-fmis/financial-pages"

import { StaticAccountingRecordPage } from "../components/static-accounting-record-page"

export default async function SchedulesPage() {
	if (!(await getSession())) redirect("/login")
	return <StaticAccountingRecordPage module={SCHEDULES_PAGE} />
}
