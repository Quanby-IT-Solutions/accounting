"use client"

import { Badge } from "@/core/components/ui/badge"
import { Card, CardContent } from "@/core/components/ui/card"
import {
	useBirFilingRemindersQuery,
	type BirFilingReminderItem,
} from "@/features/bir-compliance/api/use-bir-filing-reminders"

const EWT_FORMS = new Set(["0619-E", "1601-EQ", "1604-E"])

/** Show the notice from 30 days before the due date until the period is filed. */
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

export function BirFilingReminderStrip({ formType }: { formType: string }) {
	const query = useBirFilingRemindersQuery(EWT_FORMS.has(formType))
	if (!EWT_FORMS.has(formType)) return null
	if (query.isPending || query.isError) return null

	const asOf = query.data?.asOf ?? ""
	const notices = (query.data?.items ?? [])
		.filter(item => item.formType === formType)
		.map(item => ({ item, notice: noticeFor(item, asOf) }))
		.filter(
			(entry): entry is { item: BirFilingReminderItem; notice: Notice } =>
				entry.notice !== null
		)

	if (notices.length === 0) return null

	return (
		<Card className="rounded-lg border-amber-500/40 bg-amber-500/5 py-0 shadow-none">
			<CardContent className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4 text-sm">
				<span className="font-medium">Filing reminder</span>
				{notices.map(({ item, notice }) => (
					<div
						key={`${item.formType}-${item.periodKey}`}
						className="flex flex-wrap items-center gap-2"
					>
						<Badge variant={notice.urgent ? "default" : "secondary"}>
							{notice.label}
						</Badge>
						<span>BIR {item.formType}</span>
						<span className="text-muted-foreground">
							period {item.periodKey} · due {formatDay(item.dueDate)}
						</span>
					</div>
				))}
			</CardContent>
		</Card>
	)
}
