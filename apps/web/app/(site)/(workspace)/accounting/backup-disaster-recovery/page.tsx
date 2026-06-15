"use client"

import { ACCOUNTING_MODULES } from "@/features/accounting-fmis/accounting-modules"

import { StaticAccountingRecordPage } from "../components/static-accounting-record-page"

const accountingModule = ACCOUNTING_MODULES.find(
	module => module.slug === "backup-disaster-recovery"
)

export default function BackupDisasterRecoveryPage() {
	if (!accountingModule) return null
	return <StaticAccountingRecordPage module={accountingModule} />
}
