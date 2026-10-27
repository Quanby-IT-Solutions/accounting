"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { QueryClientProvider } from "@tanstack/react-query"

import { authClient } from "@/services/better-auth/auth-client"
import { createQueryClient } from "@/services/tanstack-query/query-client"

import {
	connectRealtime,
	getRealtimeConnectionState,
	onRealtimeCollectionUpdated,
	onRealtimeNotificationCreated,
	onRealtimeReady,
	reconnectRealtime,
	subscribeRealtimeConnectionState,
} from "./socket-client"
import { RealtimeWorkspaceContext } from "./workspace-context"
import { createRefreshScheduler, notifyWorkspaceRefresh } from "./workspace-events"

type RealtimeProviderProps = {
	userId: string
	companyId: string | null
	children: React.ReactNode
}

export function RealtimeProvider(props: RealtimeProviderProps) {
	return <ScopedRealtimeProvider key={`${props.userId}:${props.companyId}`} {...props} />
}

function ScopedRealtimeProvider({ userId, companyId, children }: RealtimeProviderProps) {
	// Switching users/companies mounts a fresh cache before any page can render
	// data from the previous identity. Ordinary refreshes preserve editor state.
	const [client] = useState(createQueryClient)
	const router = useRouter()
	const { refetch: refreshSession } = authClient.useSession()
	useEffect(() => {
		if (!companyId) return
		let active = true
		let identityDirty = true
		let recoveryPending = false
		let recoveryAttempted = false
		const scheduler = createRefreshScheduler(async () => {
			if (document.visibilityState === "hidden") {
				return
			}
			if (!active) return
			if (identityDirty) {
				identityDirty = false
				await refreshSession({ query: { disableCookieCache: true, disableRefresh: true } })
				if (!active) return
			}
			if (recoveryPending && !recoveryAttempted) {
				recoveryPending = false
				recoveryAttempted = true
				const session = await authClient.getSession({
					query: { disableCookieCache: true, disableRefresh: true },
				})
				const user = session.data?.user as
					| {
							id: string
							companyId?: string
							isSuspended?: boolean
							lockedAt?: string | null
							mustChangePassword?: boolean
					  }
					| undefined
				if (
					active &&
					user?.id === userId &&
					user.companyId === companyId &&
					!user.isSuspended &&
					!user.lockedAt &&
					!user.mustChangePassword
				)
					reconnectRealtime({ userId, companyId })
				if (!active) return
			}
			notifyWorkspaceRefresh()
			router.refresh()
			await client.invalidateQueries({ refetchType: "active" })
		})
		const stopCollection = onRealtimeCollectionUpdated(event => {
			if (event?.companyId === companyId) {
				if (["users", "setup", "workspace"].includes(event.moduleKey)) identityDirty = true
				scheduler.schedule()
			}
		})
		const stopNotification = onRealtimeNotificationCreated(event => {
			if (event?.context?.companyId === companyId) scheduler.schedule()
		})
		const stopReady = onRealtimeReady(ready => {
			if (ready?.companyId === companyId && ready?.userId === userId) {
				recoveryAttempted = false
				identityDirty = true
				scheduler.schedule()
			}
		})
		const stopStatus = subscribeRealtimeConnectionState(() => {
			if (getRealtimeConnectionState() === "disconnected") {
				recoveryPending = true
				identityDirty = true
				scheduler.schedule()
			}
		})
		const resume = (event?: Event) => {
			if (document.visibilityState !== "hidden") {
				if (event && getRealtimeConnectionState() === "disconnected") {
					recoveryPending = true
					recoveryAttempted = false
				}
				identityDirty = true
				scheduler.schedule()
			}
		}
		document.addEventListener("visibilitychange", resume)
		window.addEventListener("focus", resume)
		window.addEventListener("online", resume)
		// Reconcile a rare missed broker event even when the transport stayed up.
		const reconciliation = window.setInterval(resume, 60_000)
		const disconnect = connectRealtime({ userId, companyId })
		return () => {
			active = false
			scheduler.stop()
			stopCollection()
			stopNotification()
			stopReady()
			stopStatus()
			document.removeEventListener("visibilitychange", resume)
			window.removeEventListener("focus", resume)
			window.removeEventListener("online", resume)
			window.clearInterval(reconciliation)
			disconnect()
		}
	}, [client, router, userId, companyId, refreshSession])
	return (
		<QueryClientProvider client={client}>
			<RealtimeWorkspaceContext.Provider value={{ userId, companyId }}>
				{children}
			</RealtimeWorkspaceContext.Provider>
		</QueryClientProvider>
	)
}
