"use client"

import { useState } from "react"

import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Separator } from "@/core/components/ui/separator"
import {
	useBirFilingRemindersQuery,
	type BirFilingReminderItem,
} from "@/features/bir-compliance/api/use-bir-filing-reminders"

const NOTICE_WINDOW_DAYS = 30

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

type AmendedMonth = { key: string; count: number; label: string }

export function Bir0619ENoticeButton({
	amendedMonths,
	onOpenAmended,
	onOpenPeriod,
}: {
	amendedMonths: AmendedMonth[]
	onOpenAmended: (monthKey: string) => void
	onOpenPeriod?: (periodKey: string) => void
}) {
	const [open, setOpen] = useState(false)
	const query = useBirFilingRemindersQuery(true)
	const asOf = query.data?.asOf ?? ""
	const filingNotices = (query.data?.items ?? [])
		.filter(item => item.formType === "0619-E")
		.map(item => ({ item, notice: noticeFor(item, asOf) }))
		.filter(
			(entry): entry is { item: BirFilingReminderItem; notice: Notice } =>
				entry.notice !== null
		)

	const hasAmended = amendedMonths.length > 0
	const hasFiling = filingNotices.length > 0
	const hasAny = hasAmended || hasFiling
	const totalCount = filingNotices.length + amendedMonths.length

	return (
		<>
			<Button
				type="button"
				variant={hasAny ? "default" : "outline"}
				size="sm"
				className="relative gap-2"
				onClick={() => setOpen(true)}
			>
				<span>Notices</span>
				{hasAny ? (
					<span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-xs font-semibold text-white">
						{totalCount}
					</span>
				) : null}
			</Button>
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent className="max-w-lg">
					<DialogHeader>
						<DialogTitle>0619-E notices</DialogTitle>
						<DialogDescription>
							Items that still need your attention. They stay here until
							handled.
						</DialogDescription>
					</DialogHeader>

					<div className="space-y-4">
						{hasFiling ? (
							<section className="space-y-2">
								<h3 className="text-sm font-semibold">Filing reminders</h3>
								<ul className="space-y-2">
									{filingNotices.map(({ item, notice }) => (
										<li
											key={`${item.formType}-${item.periodKey}`}
											className="flex items-center justify-between gap-3 rounded-lg border bg-muted/30 p-3"
										>
											<div className="flex flex-wrap items-center gap-2">
												<Badge
													variant={notice.urgent ? "default" : "secondary"}
												>
													{notice.label}
												</Badge>
												<span className="text-sm">
													Period {item.periodKey} · due{" "}
													{formatDay(item.dueDate)}
												</span>
											</div>
											{onOpenPeriod ? (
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
											) : null}
										</li>
									))}
								</ul>
							</section>
						) : null}

						{hasFiling && hasAmended ? <Separator /> : null}

						{hasAmended ? (
							<section className="space-y-2">
								<h3 className="text-sm font-semibold">
									Amended filings available
								</h3>
								<p className="text-xs text-muted-foreground">
									Invoices were added after these months were filed.
								</p>
								<ul className="space-y-2">
									{amendedMonths.map(month => (
										<li
											key={month.key}
											className="flex items-center justify-between gap-3 rounded-lg border bg-muted/30 p-3"
										>
											<span className="text-sm">
												{month.count} invoice{month.count === 1 ? "" : "s"} dated{" "}
												{month.label}
											</span>
											<Button
												type="button"
												size="sm"
												variant="outline"
												onClick={() => {
													onOpenAmended(month.key)
													setOpen(false)
												}}
											>
												Open
											</Button>
										</li>
									))}
								</ul>
							</section>
						) : null}

						{!hasAny ? (
							<p className="text-sm text-muted-foreground">
								No notices right now.
							</p>
						) : null}
					</div>
				</DialogContent>
			</Dialog>
		</>
	)
}