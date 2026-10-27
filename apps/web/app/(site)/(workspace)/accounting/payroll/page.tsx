import { redirect } from "next/navigation"

import { getSession } from "@/services/better-auth/auth-server"
import { PAYROLL_PAGE } from "@/features/accounting-fmis/financial-pages"

import { StaticAccountingRecordPage } from "../components/static-accounting-record-page"

export default async function PayrollPage() {
	if (!(await getSession())) redirect("/login")
	return <StaticAccountingRecordPage module={PAYROLL_PAGE} />
}
