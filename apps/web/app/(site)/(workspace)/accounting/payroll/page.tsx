"use client"

import { PAYROLL_PAGE } from "@/features/accounting-fmis/financial-pages"

import { StaticAccountingRecordPage } from "../components/static-accounting-record-page"

export default function PayrollPage() {
	return <StaticAccountingRecordPage module={PAYROLL_PAGE} />
}
