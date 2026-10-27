import { redirect } from "next/navigation"

import { getSession } from "@/services/better-auth/auth-server"
import { TIME_SHEETS_PAGE } from "@/features/accounting-fmis/financial-pages"

import { StaticAccountingRecordPage } from "../components/static-accounting-record-page"

export default async function TimeSheetsPage() {
	if (!(await getSession())) redirect("/login")
	return <StaticAccountingRecordPage module={TIME_SHEETS_PAGE} ocrDocumentType="time-sheets" />
}
