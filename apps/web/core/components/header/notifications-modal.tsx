"use client"

import { useState } from "react"
import { Bell } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Badge } from "@/core/components/ui/badge"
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

interface Notification {
	id: string
	title: string
	message: string
	time: string
	read: boolean
}

// Mock notifications data
const mockNotifications: Notification[] = [
	{
		id: "1",
		title: "Assignment Due Soon",
		message: "Your Math assignment is due in 2 hours",
		time: "10 minutes ago",
		read: false,
	},
	{
		id: "2",
		title: "New Course Material",
		message: "New lecture slides have been uploaded for Physics 101",
		time: "1 hour ago",
		read: false,
	},
	{
		id: "3",
		title: "Grade Posted",
		message: "Your grade for Chemistry Quiz #3 has been posted",
		time: "3 hours ago",
		read: true,
	},
]

export function NotificationsModal() {
	const [notifications, setNotifications] = useState<Notification[]>(mockNotifications)
	const unreadCount = notifications.filter(n => !n.read).length

	const markAsRead = (id: string) => {
		setNotifications(prev =>
			prev.map(n => (n.id === id ? { ...n, read: true } : n))
		)
	}

	const markAllAsRead = () => {
		setNotifications(prev => prev.map(n => ({ ...n, read: true })))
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
						{notifications.length === 0 ? (
							<div className="flex h-32 items-center justify-center text-center">
								<div className="text-muted-foreground">
									<HugeiconsIcon icon={Bell} className="mx-auto h-6 w-6 mb-2 opacity-50" />
									<p className="text-xs">No notifications</p>
								</div>
							</div>
						) : (
							notifications.map(notification => (
								<div
									key={notification.id}
									className={`rounded-md border p-3 transition-colors cursor-pointer hover:bg-accent/50 ${
										!notification.read ? "bg-accent/30 border-primary/20" : ""
									}`}
									onClick={() => markAsRead(notification.id)}
								>
									<div className="flex items-start justify-between gap-2">
										<div className="flex-1 space-y-0.5">
											<div className="flex items-center gap-1.5">
												<p className="font-semibold text-xs">{notification.title}</p>
												{!notification.read && (
													<span className="h-1.5 w-1.5 rounded-full bg-primary" />
												)}
											</div>
											<p className="text-xs text-muted-foreground line-clamp-2">{notification.message}</p>
											<p className="text-[10px] text-muted-foreground">{notification.time}</p>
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
