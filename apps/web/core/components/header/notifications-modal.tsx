"use client"

import { useMemo } from "react"
import { Bell } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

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
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import { authClient } from "@/services/better-auth/auth-client"

interface Notification {
	id: string
	title: string
	message: string
	createdAt: string
	audience: "all" | "supply" | "enduser"
	readByRoles: string[]
}

const INITIAL_NOTIFICATIONS: Notification[] = []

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
	const userRole = extractRole(session?.user) ?? "supply"
	const { value: notifications, setValue: setNotifications } = useGamCollectionState<Notification[]>({
		moduleKey: "system-notifications",
		collectionKey: "items",
		initialValue: INITIAL_NOTIFICATIONS,
	})

	const visibleNotifications = useMemo(() => {
		return notifications
			.map(notification => ({
				...notification,
				audience: notification.audience ?? "all",
				createdAt: notification.createdAt ?? new Date().toISOString(),
				readByRoles: Array.isArray(notification.readByRoles) ? notification.readByRoles : [],
			}))
			.filter(notification => notification.audience === "all" || notification.audience === userRole)
			.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
	}, [notifications, userRole])

	const unreadCount = visibleNotifications.filter(n => !n.readByRoles.includes(userRole)).length

	const markAsRead = (id: string) => {
		setNotifications(prev =>
			prev.map(notification => {
				if (notification.id !== id) return notification
				const readByRoles = Array.isArray(notification.readByRoles) ? notification.readByRoles : []
				if (readByRoles.includes(userRole)) return notification
				return {
					...notification,
					readByRoles: [...readByRoles, userRole],
				}
			})
		)
	}

	const markAllAsRead = () => {
		setNotifications(prev =>
			prev.map(notification => {
				const audience = notification.audience ?? "all"
				const readByRoles = Array.isArray(notification.readByRoles) ? notification.readByRoles : []
				const shouldMark = audience === "all" || audience === userRole
				if (!shouldMark || readByRoles.includes(userRole)) return notification
				return {
					...notification,
					readByRoles: [...readByRoles, userRole],
				}
			})
		)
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
							<Button variant="ghost" size="sm" onClick={markAllAsRead} className="text-xs h-7">
								Mark all read
							</Button>
						)}
					</div>
				</DialogHeader>
				<ScrollArea className="h-[450px] pr-3">
					<div className="space-y-2">
						{visibleNotifications.length === 0 ? (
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
									onClick={() => markAsRead(notification.id)}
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
