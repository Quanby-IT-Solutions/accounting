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
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import { Separator } from "@/core/components/ui/separator"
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

type AmendedMonth = { key: string; count: number; label: string }

type PreviewItem = {
	id: string
	title: string
	subtitle: string
	dot: string
}

export function Bir0619ENoticeCard({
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
			(entry): entry is { item: BirFilingReminderItem; notice: Notice } => entry.notice !== null
		)
		.sort((a, b) => a.item.daysRemaining - b.item.daysRemaining)

	const hasAmended = amendedMonths.length > 0
	const hasFiling = filingNotices.length > 0
	const hasAny = hasAmended || hasFiling
	const totalCount = filingNotices.length + amendedMonths.length

	const preview = useMemo<PreviewItem[]>(() => {
		const filing: PreviewItem[] = filingNotices.map(({ item, notice }) => ({
			id: `filing-${item.periodKey}`,
			title: `Period ${item.periodKey}`,
			subtitle: `Due ${formatDay(item.dueDate)} · ${notice.label}`,
			dot: notice.urgent ? "bg-red-500" : "bg-amber-400",
		}))
		const amended: PreviewItem[] = amendedMonths.map(month => ({
			id: `amended-${month.key}`,
			title: `Amended filing — ${month.label}`,
			subtitle: `${month.count} invoice${month.count === 1 ? "" : "s"} added after filing`,
			dot: "bg-sky-500",
		}))
		return [...filing, ...amended].slice(0, PREVIEW_LIMIT)
	}, [filingNotices, amendedMonths])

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
								hasAny ? "bg-red-500 text-white" : "bg-muted text-muted-foreground"
							}`}
						>
							{totalCount}
						</span>
					</div>

					{!hasAny ? (
						<p className="text-muted-foreground text-sm">No notices right now.</p>
					) : (
						<ul className="space-y-2">
							{preview.map(item => (
								<li
									key={item.id}
									className="bg-muted/40 flex items-start gap-2 rounded-md px-2 py-1.5"
								>
									<span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${item.dot}`} />
									<div className="min-w-0">
										<p className="truncate text-xs font-medium">{item.title}</p>
										<p className="text-muted-foreground truncate text-[11px]">{item.subtitle}</p>
									</div>
								</li>
							))}
						</ul>
					)}

					<p className="text-muted-foreground text-[11px]">
						{hasAny
							? totalCount > PREVIEW_LIMIT
								? `+${totalCount - PREVIEW_LIMIT} more · click to view all`
								: "Click to view all notices"
							: "Filing reminders and amended scenarios will appear here."}
					</p>
				</CardContent>
			</Card>

			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent className="max-w-2xl">
					<DialogHeader className="space-y-1">
						<DialogTitle>0619-E notices</DialogTitle>
						<DialogDescription>
							Items that still need your attention. They stay here until handled.
						</DialogDescription>
					</DialogHeader>

					{!hasAny ? (
						<div className="bg-muted/20 rounded-lg border border-dashed px-6 py-10 text-center">
							<p className="text-sm font-medium">No notices right now</p>
							<p className="text-muted-foreground mt-1 text-xs">
								Filing reminders and amended scenarios will appear here.
							</p>
						</div>
					) : (
						<div className="max-h-[65vh] space-y-6 overflow-y-auto pr-1">
							{hasFiling ? (
								<section className="space-y-3">
									<div className="flex items-center justify-between">
										<h3 className="text-sm font-semibold tracking-tight">Filing reminders</h3>
										<span className="text-muted-foreground text-xs">
											{filingNotices.length} open
										</span>
									</div>
									<ul className="space-y-2">
										{filingNotices.map(({ item, notice }) => (
											<li
												key={`${item.formType}-${item.periodKey}`}
												className="bg-card flex items-center justify-between gap-4 rounded-lg border p-4"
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
														<span className="text-sm font-medium">Period {item.periodKey}</span>
													</div>
													<p className="text-muted-foreground text-xs">
														Due {formatDay(item.dueDate)}
													</p>
												</div>
												{onOpenPeriod ? (
													<RowActionsMenu
														label={"Actions for " + `${item.formType}-${item.periodKey}`}
													>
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
													</RowActionsMenu>
												) : null}
											</li>
										))}
									</ul>
								</section>
							) : null}

							{hasFiling && hasAmended ? <Separator /> : null}

							{hasAmended ? (
								<section className="space-y-3">
									<div className="flex items-center justify-between">
										<h3 className="text-sm font-semibold tracking-tight">
											Amended filings available
										</h3>
										<span className="text-muted-foreground text-xs">
											{amendedMonths.length} month
											{amendedMonths.length === 1 ? "" : "s"}
										</span>
									</div>
									<p className="text-muted-foreground text-xs">
										Invoices were added after these months were filed.
									</p>
									<ul className="space-y-2">
										{amendedMonths.map(month => (
											<li
												key={month.key}
												className="bg-card flex items-center justify-between gap-4 rounded-lg border p-4"
											>
												<div className="min-w-0 space-y-1">
													<span className="text-sm font-medium">
														{month.count} invoice
														{month.count === 1 ? "" : "s"} dated {month.label}
													</span>
													<p className="text-muted-foreground text-xs">
														Re-open the form to include them.
													</p>
												</div>
												<RowActionsMenu label={`Actions for ${month.key}`}>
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
												</RowActionsMenu>
											</li>
										))}
									</ul>
								</section>
							) : null}
						</div>
					)}
				</DialogContent>
			</Dialog>
		</>
	)
}
