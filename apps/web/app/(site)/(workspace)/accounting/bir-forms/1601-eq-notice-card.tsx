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
import {
	use1601EQPreviewQuery,
	useBirFormsQuery,
	type Bir1601EQPreviewInput,
} from "@/features/bir-compliance/api/use-bir-compliance"
import {
	useBirFilingRemindersQuery,
	type BirFilingReminderItem,
} from "@/features/bir-compliance/api/use-bir-filing-reminders"

import {
	blockedMonthsForQuarter,
	latestSubmittedByQuarter,
	monthKey,
	quarterKey,
	submitted0619EMonths,
} from "./1601-eq-amendment"

const NOTICE_WINDOW_DAYS = 30
const PREVIEW_LIMIT = 2
const QUARTERS = [1, 2, 3, 4] as const

function formatDay(value: string) {
	const parsed = new Date(`${value}T12:00:00`)
	if (Number.isNaN(parsed.getTime())) return value
	return parsed.toLocaleDateString("en-PH", {
		month: "short",
		day: "numeric",
		year: "numeric",
	})
}

function monthLabel(year: number, month: number) {
	return `${new Date(Date.UTC(year, month - 1, 1)).toLocaleString("en-US", {
		month: "long",
	})} ${year}`
}

function currentManilaYear() {
	const parts = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Manila",
		year: "numeric",
	}).formatToParts(new Date())
	return Number(parts.find(part => part.type === "year")?.value ?? "0")
}

type Notice = { label: string; urgent: boolean }

type BlockedEntry = { id: string; year: number; quarter: number; month: number }
type AmendedEntry = { id: string; year: number; quarter: number }
type PreviewItem = { id: string; title: string; subtitle: string; dot: string }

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

export function Bir1601EQNoticeCard({
	onOpenPeriod,
	onOpenMonthly,
	onOpenAmendedQuarter,
}: {
	onOpenPeriod: (periodKey: string) => void
	onOpenMonthly: (monthKey: string) => void
	onOpenAmendedQuarter: (year: number, quarter: number) => void
}) {
	const [open, setOpen] = useState(false)
	const query = useBirFilingRemindersQuery(true)
	const quarterlyFormsQuery = useBirFormsQuery({ formType: "1601-EQ" })
	const monthlyFormsQuery = useBirFormsQuery({ formType: "0619-E" })
	const year = currentManilaYear()

	const asOf = query.data?.asOf ?? ""
	const filingNotices = (query.data?.items ?? [])
		.filter(item => item.formType === "1601-EQ")
		.map(item => ({ item, notice: noticeFor(item, asOf) }))
		.filter(
			(entry): entry is { item: BirFilingReminderItem; notice: Notice } => entry.notice !== null
		)
		.sort((a, b) => a.item.daysRemaining - b.item.daysRemaining)

	const submittedMonths = useMemo(
		() => submitted0619EMonths(monthlyFormsQuery.data ?? []),
		[monthlyFormsQuery.data]
	)
	const quarterlyByKey = useMemo(
		() => latestSubmittedByQuarter(quarterlyFormsQuery.data ?? []),
		[quarterlyFormsQuery.data]
	)

	// Filed quarters that credit a month no longer backed by a submitted 0619-E.
	// Computed from form records, so it survives the month leaving the reminder
	// window and clears as soon as a replacement is submitted.
	const blocked = useMemo<BlockedEntry[]>(() => {
		const entries: BlockedEntry[] = []
		for (const [key, record] of quarterlyByKey) {
			const data = record.formData as { year?: unknown; quarter?: unknown } | null
			const formYear = Number(data?.year)
			const formQuarter = Number(data?.quarter)
			if (!Number.isInteger(formYear) || !Number.isInteger(formQuarter)) continue
			for (const month of blockedMonthsForQuarter(record.formData, submittedMonths)) {
				entries.push({ id: `${key}-${month}`, year: formYear, quarter: formQuarter, month })
			}
		}
		return entries.sort((a, b) => b.year * 100 + b.month - (a.year * 100 + a.month))
	}, [quarterlyByKey, submittedMonths])

	// The filed return is recomputed server-side; only a real difference in the
	// source-driven lines counts, and a blocked quarter takes precedence.
	const previewInputs = useMemo<(Bir1601EQPreviewInput | null)[]>(
		() =>
			QUARTERS.map(quarter =>
				quarterlyByKey.has(quarterKey(year, quarter))
					? {
							formType: "1601EQ" as const,
							taxableYear: year,
							taxablePeriod: `Q${quarter}`,
							willfulNeglectOrFraud: false,
						}
					: null
			),
		[quarterlyByKey, year]
	)
	const q1 = use1601EQPreviewQuery(previewInputs[0] ?? null)
	const q2 = use1601EQPreviewQuery(previewInputs[1] ?? null)
	const q3 = use1601EQPreviewQuery(previewInputs[2] ?? null)
	const q4 = use1601EQPreviewQuery(previewInputs[3] ?? null)

	const amended = useMemo<AmendedEntry[]>(() => {
		const previews = [q1.data, q2.data, q3.data, q4.data]
		const entries: AmendedEntry[] = []
		previews.forEach((data, index) => {
			const amendment = data?.amendment
			if (!amendment?.changed) return
			if (amendment.blockedMonths.length > 0) return
			const quarter = index + 1
			entries.push({ id: quarterKey(year, quarter), year, quarter })
		})
		return entries
	}, [q1.data, q2.data, q3.data, q4.data, year])

	const totalCount = filingNotices.length + blocked.length + amended.length
	const hasAny = totalCount > 0

	const preview = useMemo<PreviewItem[]>(() => {
		const items: PreviewItem[] = []
		for (const entry of blocked) {
			items.push({
				id: `blocked-${entry.id}`,
				title: `Missing 0619-E — ${monthLabel(entry.year, entry.month)}`,
				subtitle: `Q${entry.quarter} ${entry.year} credits this month without its monthly return`,
				dot: "bg-red-500",
			})
		}
		for (const entry of amended) {
			items.push({
				id: `amended-${entry.id}`,
				title: `Amended 1601-EQ available — Q${entry.quarter} ${entry.year}`,
				subtitle: "Recomputed totals no longer match the filed return",
				dot: "bg-amber-400",
			})
		}
		for (const { item, notice } of filingNotices) {
			items.push({
				id: `filing-${item.periodKey}`,
				title: `Period ${item.periodKey}`,
				subtitle: `Due ${formatDay(item.dueDate)} · ${notice.label}`,
				dot: notice.urgent ? "bg-red-500" : "bg-amber-400",
			})
		}
		return items.slice(0, PREVIEW_LIMIT)
	}, [blocked, amended, filingNotices])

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
							: "Filing reminders and amendment notices will appear here."}
					</p>
				</CardContent>
			</Card>

			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent className="max-w-2xl">
					<DialogHeader className="space-y-1">
						<DialogTitle>1601-EQ notices</DialogTitle>
						<DialogDescription>
							Items that still need your attention. They stay here until handled.
						</DialogDescription>
					</DialogHeader>

					{!hasAny ? (
						<div className="bg-muted/20 rounded-lg border border-dashed px-6 py-10 text-center">
							<p className="text-sm font-medium">No notices right now</p>
							<p className="text-muted-foreground mt-1 text-xs">
								Filing reminders and amendment notices will appear here.
							</p>
						</div>
					) : (
						<div className="max-h-[65vh] space-y-5 overflow-y-auto pr-1">
							{blocked.length > 0 ? (
								<section className="space-y-3">
									<div className="flex items-center justify-between">
										<h3 className="text-sm font-semibold tracking-tight">Missing 0619-E</h3>
										<span className="text-muted-foreground text-xs">{blocked.length} open</span>
									</div>
									<ul className="space-y-2">
										{blocked.map(entry => (
											<li
												key={entry.id}
												className="bg-card flex items-center justify-between gap-4 rounded-lg border p-4"
											>
												<div className="min-w-0 space-y-1">
													<div className="flex flex-wrap items-center gap-2">
														<Badge variant="destructive">Replacement needed</Badge>
														<span className="text-sm font-medium">
															{monthLabel(entry.year, entry.month)}
														</span>
													</div>
													<p className="text-muted-foreground text-xs">
														Q{entry.quarter} {entry.year} credits this month, but its monthly return
														is gone.
													</p>
												</div>
												<RowActionsMenu label={`Actions for ${entry.id}`}>
													<Button
														type="button"
														size="sm"
														variant="outline"
														onClick={() => {
															onOpenMonthly(monthKey(entry.year, entry.month))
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

							{amended.length > 0 ? (
								<section className="space-y-3">
									<div className="flex items-center justify-between">
										<h3 className="text-sm font-semibold tracking-tight">
											Amended filings available
										</h3>
										<span className="text-muted-foreground text-xs">{amended.length} open</span>
									</div>
									<ul className="space-y-2">
										{amended.map(entry => (
											<li
												key={entry.id}
												className="bg-card flex items-center justify-between gap-4 rounded-lg border p-4"
											>
												<div className="min-w-0 space-y-1">
													<div className="flex flex-wrap items-center gap-2">
														<Badge variant="secondary">Amended</Badge>
														<span className="text-sm font-medium">
															Q{entry.quarter} {entry.year}
														</span>
													</div>
													<p className="text-muted-foreground text-xs">
														Recomputed totals no longer match the filed return.
													</p>
												</div>
												<RowActionsMenu label={`Actions for ${entry.id}`}>
													<Button
														type="button"
														size="sm"
														variant="outline"
														onClick={() => {
															onOpenAmendedQuarter(entry.year, entry.quarter)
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

							{filingNotices.length > 0 ? (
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
