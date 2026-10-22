"use client"

import { useState } from "react"
import { MessageSquare, Search, Send } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Avatar, AvatarFallback, AvatarImage } from "@/core/components/ui/avatar"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { ScrollArea } from "@/core/components/ui/scroll-area"
import { Separator } from "@/core/components/ui/separator"

interface Message {
	id: string
	sender: string
	avatar?: string
	message: string
	time: string
	unread: boolean
}

// Mock messages data
const mockMessages: Message[] = [
	{
		id: "1",
		sender: "Prof. John Smith",
		message: "Don't forget to submit your assignment by Friday",
		time: "5m ago",
		unread: true,
	},
	{
		id: "2",
		sender: "Sarah Johnson",
		message: "Hey! Can we work on the group project tomorrow?",
		time: "1h ago",
		unread: true,
	},
	{
		id: "3",
		sender: "Dr. Emily Chen",
		message: "Great work on your presentation today!",
		time: "3h ago",
		unread: false,
	},
]

export function MessagingModal() {
	const [messages, setMessages] = useState<Message[]>(mockMessages)
	const [selectedMessage, setSelectedMessage] = useState<Message | null>(null)
	const unreadCount = messages.filter(m => m.unread).length

	const markAsRead = (id: string) => {
		setMessages(prev => prev.map(m => (m.id === id ? { ...m, unread: false } : m)))
	}

	return (
		<Dialog>
			<DialogTrigger className="ring-offset-background hover:bg-accent hover:text-foreground-foreground focus-visible:ring-ring relative inline-flex h-9 w-9 items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50">
				<HugeiconsIcon icon={MessageSquare} strokeWidth={2} className="h-5 w-5" />
				{unreadCount > 0 && (
					<>
						<span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-blue-500" />
						<span className="sr-only">{unreadCount} unread messages</span>
					</>
				)}
			</DialogTrigger>
			<DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden sm:max-w-[380px]">
				<DialogHeader className="shrink-0 pr-7">
					<DialogTitle className="text-base">Messages</DialogTitle>
					<DialogDescription className="text-xs">{unreadCount} unread</DialogDescription>
				</DialogHeader>
				<div className="flex min-h-0 flex-col gap-3">
					<div className="relative shrink-0">
						<HugeiconsIcon
							icon={Search}
							className="text-muted-foreground absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2"
						/>
						<Input placeholder="Search..." className="h-8 pl-8 text-xs" />
					</div>
					<Separator />
					<ScrollArea className="h-[min(450px,calc(100dvh-15rem))] min-h-0">
						{selectedMessage ? (
							<div className="space-y-3">
								<Button
									variant="ghost"
									size="sm"
									onClick={() => setSelectedMessage(null)}
									className="h-7 text-xs"
								>
									← Back
								</Button>
								<div className="space-y-3">
									<div className="flex items-center gap-2">
										<Avatar className="h-8 w-8">
											<AvatarImage src={selectedMessage.avatar} />
											<AvatarFallback className="text-xs">
												{selectedMessage.sender
													.split(" ")
													.map(n => n[0])
													.join("")}
											</AvatarFallback>
										</Avatar>
										<div>
											<p className="text-xs font-semibold">{selectedMessage.sender}</p>
											<p className="text-muted-foreground text-[10px]">{selectedMessage.time}</p>
										</div>
									</div>
									<div className="bg-muted rounded-md p-3">
										<p className="text-xs">{selectedMessage.message}</p>
									</div>
									<div className="flex gap-2">
										<Input placeholder="Reply..." className="h-8 text-xs" />
										<Button size="icon" className="h-8 w-8">
											<HugeiconsIcon icon={Send} className="h-3.5 w-3.5" />
										</Button>
									</div>
								</div>
							</div>
						) : (
							<div className="space-y-2">
								{messages.length === 0 ? (
									<div className="flex h-32 items-center justify-center text-center">
										<div className="text-muted-foreground">
											<HugeiconsIcon
												icon={MessageSquare}
												className="mx-auto mb-2 h-6 w-6 opacity-50"
											/>
											<p className="text-xs">No messages</p>
										</div>
									</div>
								) : (
									messages.map(message => (
										<div
											key={message.id}
											className={`hover:bg-accent/50 cursor-pointer rounded-md border p-3 transition-colors ${
												message.unread ? "bg-accent/30 border-primary/20" : ""
											}`}
											onClick={() => {
												markAsRead(message.id)
												setSelectedMessage(message)
											}}
										>
											<div className="flex items-start gap-2">
												<Avatar className="h-8 w-8">
													<AvatarImage src={message.avatar} />
													<AvatarFallback className="text-xs">
														{message.sender
															.split(" ")
															.map(n => n[0])
															.join("")}
													</AvatarFallback>
												</Avatar>
												<div className="flex-1 space-y-0.5">
													<div className="flex items-center justify-between">
														<div className="flex items-center gap-1.5">
															<p className="text-xs font-semibold">{message.sender}</p>
															{message.unread && (
																<span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
															)}
														</div>
														<p className="text-muted-foreground text-[10px]">{message.time}</p>
													</div>
													<p className="text-muted-foreground line-clamp-1 text-xs">
														{message.message}
													</p>
												</div>
											</div>
										</div>
									))
								)}
							</div>
						)}
					</ScrollArea>
				</div>
			</DialogContent>
		</Dialog>
	)
}
