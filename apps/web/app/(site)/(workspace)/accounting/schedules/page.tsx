"use client"

import { SCHEDULES_PAGE } from "@/features/accounting-fmis/financial-pages"

import { StaticAccountingRecordPage } from "../components/static-accounting-record-page"

export default function SchedulesPage() {
	return <StaticAccountingRecordPage module={SCHEDULES_PAGE} />
}
