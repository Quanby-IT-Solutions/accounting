import { redirect } from "next/navigation"

import { getSession } from "@/services/better-auth/auth-server"
import { ReleaseLog } from "@/features/release-log/components/release-log"

export default async function ReleaseLogPage() {
	const session = await getSession()
	if (!session || !("isPlatformAdmin" in session.user) || session.user.isPlatformAdmin !== true)
		redirect("/dashboard")

	return <ReleaseLog userId={session.user.id} />
}
