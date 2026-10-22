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
import { authClient } from "@/services/better-auth/auth-client"
import { orpc } from "@/services/orpc/client"
import type { V1Outputs } from "@/services/orpc/contract-types"
import { onRealtimeNotificationCreated } from "@/services/realtime/socket-client"
import {
	useMarkAllNotificationsReadMutation,
	useMarkNotificationReadMutation,
	useNotificationsQuery,
} from "@/features/notifications/api/use-notifications"

interface Notification {
	id: string
	title: string
	message: string
	createdAt: string
	audience: "all" | NonNullable<V1Outputs["notifications"]["list"][number]["audience"]>
	readByUserIds: string[]
	deepLink?: string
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
	const userId = session?.user.id

	const notificationsQuery = useNotificationsQuery()
	const markReadMutation = useMarkNotificationReadMutation()
	const markAllMutation = useMarkAllNotificationsReadMutation()

	const visibleNotifications = useMemo(() => {
		return (notificationsQuery.data ?? [])
			.map(notification => ({
				...notification,
				audience: notification.audience ?? "all",
				createdAt: notification.createdAt ?? new Date().toISOString(),
				readByUserIds: Array.isArray(notification.readByUserIds) ? notification.readByUserIds : [],
			}))
			.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
	}, [notificationsQuery.data])

	useEffect(() => {
		return onRealtimeNotificationCreated(() => {
			void queryClient.invalidateQueries({ queryKey: orpc.notifications.key() })
		})
	}, [queryClient])

	const unreadCount = visibleNotifications.filter(
		n => !userId || !n.readByUserIds.includes(userId)
	).length

	const markAsRead = async (id: string) => {
		const target = visibleNotifications.find(notification => notification.id === id)
		if (!target || !userId || target.readByUserIds.includes(userId)) return
		await markReadMutation.mutateAsync({ id })
	}

	const markAllAsRead = () => {
		markAllMutation.mutate({})
	}

	return (
		<Dialog>
			<DialogTrigger className="ring-offset-background hover:bg-accent hover:text-foreground-foreground focus-visible:ring-ring relative inline-flex h-9 w-9 items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50">
				<HugeiconsIcon icon={Bell} strokeWidth={2} className="h-5 w-5" />
				{unreadCount > 0 && (
					<>
						<span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-red-500" />
						<span className="sr-only">{unreadCount} unread notifications</span>
					</>
				)}
			</DialogTrigger>
			<DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden sm:max-w-[380px]">
				<DialogHeader className="shrink-0 pr-7">
					<div className="flex flex-wrap items-start justify-between gap-2">
						<div>
							<DialogTitle className="text-base">Notifications</DialogTitle>
							<DialogDescription className="text-xs">
								{unreadCount} unread · generated automatically from system activity
							</DialogDescription>
						</div>
						{unreadCount > 0 && (
							<Button
								variant="ghost"
								size="sm"
								onClick={markAllAsRead}
								className="h-7 text-xs"
								disabled={markAllMutation.isPending}
							>
								Mark all read
							</Button>
						)}
					</div>
				</DialogHeader>
				<ScrollArea className="h-[min(450px,calc(100dvh-12rem))] min-h-0 pr-3">
					<div className="space-y-2">
						{notificationsQuery.isLoading ? (
							<div className="text-muted-foreground flex h-32 items-center justify-center text-center text-xs">
								Loading notifications...
							</div>
						) : visibleNotifications.length === 0 ? (
							<div className="flex h-32 items-center justify-center text-center">
								<div className="text-muted-foreground">
									<HugeiconsIcon icon={Bell} className="mx-auto mb-2 h-6 w-6 opacity-50" />
									<p className="text-xs">No notifications</p>
								</div>
							</div>
						) : (
							visibleNotifications.map(notification => (
								<div
									key={notification.id}
									className={`hover:bg-accent/50 cursor-pointer rounded-md border p-3 transition-colors ${
										!userId || !notification.readByUserIds.includes(userId)
											? "bg-accent/30 border-primary/20"
											: ""
									}`}
									onClick={() => {
										void (async () => {
											await markAsRead(notification.id)
											if (notification.deepLink) {
												window.location.href = notification.deepLink
											}
										})()
									}}
								>
									<div className="flex items-start justify-between gap-2">
										<div className="min-w-0 flex-1 space-y-0.5">
											<div className="flex items-center gap-1.5">
												<p className="text-xs font-semibold wrap-anywhere">{notification.title}</p>
												{(!userId || !notification.readByUserIds.includes(userId)) && (
													<span className="bg-primary h-1.5 w-1.5 rounded-full" />
												)}
											</div>
											<p className="text-muted-foreground line-clamp-2 text-xs">
												{notification.message}
											</p>
											<p className="text-muted-foreground text-[10px]">
												{formatTime(notification.createdAt)}
											</p>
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
