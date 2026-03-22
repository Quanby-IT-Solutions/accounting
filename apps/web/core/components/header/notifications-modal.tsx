"use client"

import { useEffect, useMemo } from "react"
import { Bell } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useQueryClient } from "@tanstack/react-query"

import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/core/components/ui/dialog"
import { ScrollArea } from "@/core/components/ui/scroll-area"
import {
	useMarkAllNotificationsReadMutation,
	useMarkNotificationReadMutation,
	useNotificationsQuery,
} from "@/features/notifications/api/use-notifications"
import { authClient } from "@/services/better-auth/auth-client"
import { orpc } from "@/services/orpc/client"
import { onRealtimeNotificationCreated } from "@/services/realtime/socket-client"

interface Notification {
	id: string
	title: string
	message: string
	createdAt: string
	audience: "all" | "superadmin" | "accounting" | "supply" | "inspection" | "enduser"
	readByRoles: string[]
	deepLink?: string
}

function extractRole(user: unknown): string | null {
	if (!user || typeof user !== "object" || !("role" in user)) return null
	const role = (user as { role?: unknown }).role
	return typeof role === "string" ? role : null
}

function formatTime(value: string) {
	try {
		return new Date(value).toLocaleString("en-PH", {
			month: "short",
			day: "2-digit",
			hour: "2-digit",
			minute: "2-digit",
		})
	} catch {
		return value
	}
}

export function NotificationsModal() {
	const { data: session } = authClient.useSession()
	const queryClient = useQueryClient()
	const userRole =
		(extractRole(session?.user) as
			| "superadmin"
			| "accounting"
			| "supply"
			| "inspection"
			| "enduser"
			| null) ?? "supply"

	const notificationsQuery = useNotificationsQuery(userRole)
	const markReadMutation = useMarkNotificationReadMutation()
	const markAllMutation = useMarkAllNotificationsReadMutation()

	const visibleNotifications = useMemo(() => {
		return (notificationsQuery.data ?? [])
			.map(notification => ({
				...notification,
				audience: notification.audience ?? "all",
				createdAt: notification.createdAt ?? new Date().toISOString(),
				readByRoles: Array.isArray(notification.readByRoles) ? notification.readByRoles : [],
			}))
			.filter(notification => notification.audience === "all" || notification.audience === userRole)
			.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
	}, [notificationsQuery.data, userRole])

	useEffect(() => {
		return onRealtimeNotificationCreated(() => {
			void queryClient.invalidateQueries({ queryKey: orpc.notifications.key() })
		})
	}, [queryClient])

	const unreadCount = visibleNotifications.filter(n => !n.readByRoles.includes(userRole)).length

	const markAsRead = (id: string) => {
		const target = visibleNotifications.find(notification => notification.id === id)
		if (!target || target.readByRoles.includes(userRole)) return
		markReadMutation.mutate({ id, role: userRole })
	}

	const markAllAsRead = () => {
		markAllMutation.mutate({ role: userRole })
	}

	return (
		<Dialog>
			<DialogTrigger className="relative inline-flex h-9 w-9 items-center justify-center rounded-md text-sm font-medium ring-offset-background transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50">
				<HugeiconsIcon icon={Bell} strokeWidth={2} className="h-5 w-5" />
				{unreadCount > 0 && (
					<>
						<span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-red-500" />
						<span className="sr-only">{unreadCount} unread notifications</span>
					</>
				)}
			</DialogTrigger>
			<DialogContent className="sm:max-w-[380px] max-h-[85vh]">
				<DialogHeader>
					<div className="flex items-center justify-between">
						<div>
							<DialogTitle className="text-base">Notifications</DialogTitle>
							<DialogDescription className="text-xs">
								{unreadCount} unread
							</DialogDescription>
						</div>
						{unreadCount > 0 && (
							<Button
								variant="ghost"
								size="sm"
								onClick={markAllAsRead}
								className="text-xs h-7"
								disabled={markAllMutation.isPending}
							>
								Mark all read
							</Button>
						)}
					</div>
				</DialogHeader>
				<ScrollArea className="h-[450px] pr-3">
					<div className="space-y-2">
						{notificationsQuery.isLoading ? (
							<div className="flex h-32 items-center justify-center text-center text-xs text-muted-foreground">
								Loading notifications...
							</div>
						) : visibleNotifications.length === 0 ? (
							<div className="flex h-32 items-center justify-center text-center">
								<div className="text-muted-foreground">
									<HugeiconsIcon icon={Bell} className="mx-auto h-6 w-6 mb-2 opacity-50" />
									<p className="text-xs">No notifications</p>
								</div>
							</div>
						) : (
							visibleNotifications.map(notification => (
								<div
									key={notification.id}
									className={`rounded-md border p-3 transition-colors cursor-pointer hover:bg-accent/50 ${
										!notification.readByRoles.includes(userRole)
											? "bg-accent/30 border-primary/20"
											: ""
									}`}
									onClick={() => {
										markAsRead(notification.id)
										if (notification.deepLink) {
											window.location.href = notification.deepLink
										}
									}}
								>
									<div className="flex items-start justify-between gap-2">
										<div className="flex-1 space-y-0.5">
											<div className="flex items-center gap-1.5">
												<p className="font-semibold text-xs">{notification.title}</p>
												{!notification.readByRoles.includes(userRole) && (
													<span className="h-1.5 w-1.5 rounded-full bg-primary" />
												)}
											</div>
											<p className="text-xs text-muted-foreground line-clamp-2">{notification.message}</p>
											<p className="text-[10px] text-muted-foreground">{formatTime(notification.createdAt)}</p>
										</div>
									</div>
								</div>
							))
						)}
					</div>
				</ScrollArea>
			</DialogContent>
		</Dialog>
	)
}
