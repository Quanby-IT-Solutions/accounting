import { RoleDashboard } from "@/features/dashboard/components/role-dashboard"

export default function SuperadminDashboardPage() {
	return <RoleDashboard forcedRole="system_admin" />
}
