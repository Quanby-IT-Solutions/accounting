import { redirect } from "next/navigation"

import { getSession } from "@/services/better-auth/auth-server"
import { BACKUP_DISASTER_RECOVERY_PAGE } from "@/features/accounting-fmis/backup-disaster-recovery-page"
import { RecoveryObjectives } from "@/features/bir-technical/panels"

import { StaticAccountingRecordPage } from "../components/static-accounting-record-page"

export default async function BackupDisasterRecoveryPage() {
	const session = await getSession()
	if (!session) redirect("/login")
	const companyId = (session.user as { companyId?: string | null }).companyId ?? ""
	return (
		<>
			<RecoveryObjectives companyId={companyId} />
			<StaticAccountingRecordPage module={BACKUP_DISASTER_RECOVERY_PAGE} />
		</>
	)
}
