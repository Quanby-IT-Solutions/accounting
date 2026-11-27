"use client"

import { useMemo, useState } from "react"

import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Card, CardContent } from "@/core/components/ui/card"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import {
	useBirFilingRemindersQuery,
	type BirFilingReminderItem,
} from "@/features/bir-compliance/api/use-bir-filing-reminders"

const NOTICE_WINDOW_DAYS = 30
const PREVIEW_LIMIT = 2

function formatDay(value: string) {
	const parsed = new Date(`${value}T12:00:00`)
	if (Number.isNaN(parsed.getTime())) return value
	return parsed.toLocaleDateString("en-PH", {
		month: "short",
		day: "numeric",
		year: "numeric",
	})
}

type Notice = { label: string; urgent: boolean }

function noticeFor(item: BirFilingReminderItem, asOf: string): Notice | null {
	if (item.isFiled || item.state !== "open") return null
	if (item.snoozedUntil && asOf < item.snoozedUntil) return null
	if (item.daysRemaining > NOTICE_WINDOW_DAYS) return null
	if (item.daysRemaining < 0) {
		const days = Math.abs(item.daysRemaining)
		return { label: `${days} day${days === 1 ? "" : "s"} overdue`, urgent: true }
	}
	if (item.daysRemaining === 0) return { label: "Due today", urgent: true }
	return {
		label: `Due in ${item.daysRemaining} day${item.daysRemaining === 1 ? "" : "s"}`,
		urgent: item.daysRemaining <= 10,
	}
}

export function Bir1604ENoticeCard({
	onOpenPeriod,
}: {
	onOpenPeriod: (periodKey: string) => void
}) {
	const [open, setOpen] = useState(false)
	const query = useBirFilingRemindersQuery(true)
	const asOf = query.data?.asOf ?? ""
	const filingNotices = (query.data?.items ?? [])
		.filter(item => item.formType === "1604-E")
		.map(item => ({ item, notice: noticeFor(item, asOf) }))
		.filter(
			(entry): entry is { item: BirFilingReminderItem; notice: Notice } =>
				entry.notice !== null
		)
		.sort((a, b) => a.item.daysRemaining - b.item.daysRemaining)

	const totalCount = filingNotices.length
	const hasAny = totalCount > 0

	const preview = useMemo(
		() =>
			filingNotices.slice(0, PREVIEW_LIMIT).map(({ item, notice }) => ({
				id: item.periodKey,
				title: `Year ${item.periodKey}`,
				subtitle: `Due ${formatDay(item.dueDate)} · ${notice.label}`,
				dot: notice.urgent ? "bg-red-500" : "bg-amber-400",
			})),
		[filingNotices]
	)

	return (
		<>
			<Card
				role="button"
				tabIndex={0}
				aria-label={`Notices, ${totalCount} open`}
				onClick={() => setOpen(true)}
				onKeyDown={event => {
					if (event.key === "Enter" || event.key === " ") {
						event.preventDefault()
						setOpen(true)
					}
				}}
				className="h-full cursor-pointer rounded-2xl py-0 shadow-none transition hover:opacity-95"
			>
				<CardContent className="space-y-3 p-5">
					<div className="flex items-center justify-between gap-3">
						<h3 className="text-sm font-semibold">Notices</h3>
						<span
							className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
								hasAny
									? "bg-red-500 text-white"
									: "bg-muted text-muted-foreground"
							}`}
						>
							{totalCount}
						</span>
					</div>

					{!hasAny ? (
						<p className="text-sm text-muted-foreground">
							No notices right now.
						</p>
					) : (
						<ul className="space-y-2">
							{preview.map(item => (
								<li
									key={item.id}
									className="flex items-start gap-2 rounded-md bg-muted/40 px-2 py-1.5"
								>
									<span
										className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${item.dot}`}
									/>
									<div className="min-w-0">
										<p className="truncate text-xs font-medium">{item.title}</p>
										<p className="truncate text-[11px] text-muted-foreground">
											{item.subtitle}
										</p>
									</div>
								</li>
							))}
						</ul>
					)}

					<p className="text-[11px] text-muted-foreground">
						{hasAny
							? totalCount > PREVIEW_LIMIT
								? `+${totalCount - PREVIEW_LIMIT} more · click to view all`
								: "Click to view all notices"
							: "Filing reminders will appear here."}
					</p>
				</CardContent>
			</Card>

			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent className="max-w-2xl">
					<DialogHeader className="space-y-1">
						<DialogTitle>1604-E notices</DialogTitle>
						<DialogDescription>
							Items that still need your attention. They stay here until handled.
						</DialogDescription>
					</DialogHeader>

					{!hasAny ? (
						<div className="rounded-lg border border-dashed bg-muted/20 px-6 py-10 text-center">
							<p className="text-sm font-medium">No notices right now</p>
							<p className="mt-1 text-xs text-muted-foreground">
								Filing reminders will appear here.
							</p>
						</div>
					) : (
						<section className="space-y-3">
							<div className="flex items-center justify-between">
								<h3 className="text-sm font-semibold tracking-tight">
									Filing reminders
								</h3>
								<span className="text-xs text-muted-foreground">
									{totalCount} open
								</span>
							</div>
							<ul className="max-h-[65vh] space-y-2 overflow-y-auto pr-1">
								{filingNotices.map(({ item, notice }) => (
									<li
										key={`${item.formType}-${item.periodKey}`}
										className="flex items-center justify-between gap-4 rounded-lg border bg-card p-4"
									>
										<div className="min-w-0 space-y-1">
											<div className="flex flex-wrap items-center gap-2">
												<Badge
													variant={
														notice.urgent
															? item.daysRemaining < 0
																? "destructive"
																: "default"
															: "secondary"
													}
												>
													{notice.label}
												</Badge>
												<span className="text-sm font-medium">
													Year {item.periodKey}
												</span>
											</div>
											<p className="text-xs text-muted-foreground">
												Due {formatDay(item.dueDate)}
											</p>
										</div>
										<Button
											type="button"
											size="sm"
											variant="outline"
											onClick={() => {
												onOpenPeriod(item.periodKey)
												setOpen(false)
											}}
										>
											Open
										</Button>
									</li>
								))}
							</ul>
						</section>
					)}
				</DialogContent>
			</Dialog>
		</>
	)
}
