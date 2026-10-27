import { redirect } from "next/navigation"

import { getSession } from "@/services/better-auth/auth-server"
import { BACKUP_DISASTER_RECOVERY_PAGE } from "@/features/accounting-fmis/backup-disaster-recovery-page"

import { StaticAccountingRecordPage } from "../components/static-accounting-record-page"

export default async function BackupDisasterRecoveryPage() {
	if (!(await getSession())) redirect("/login")
	return <StaticAccountingRecordPage module={BACKUP_DISASTER_RECOVERY_PAGE} />
}
