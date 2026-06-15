"use client"

import { ACCOUNTING_MODULES } from "@/features/accounting-fmis/accounting-modules"

import { StaticAccountingRecordPage } from "../components/static-accounting-record-page"

const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === "trial-balance")

export default function TrialBalancePage() {
	if (!accountingModule) return null
	return <StaticAccountingRecordPage module={accountingModule} />
}
