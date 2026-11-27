"use client"

import { useQuery } from "@tanstack/react-query"

export type BirFilingReminderItem = {
	formType: string
	periodKey: string
	periodStart: string
	periodEnd: string
	dueDate: string
	daysRemaining: number
	isFiled: boolean
	state: "open" | "satisfied" | "waived"
	snoozedUntil: string | null
	waivedReason: string | null
	sentTriggers: string[]
	lastNotifiedAt: string | null
}

export type BirFilingReminderList = {
	asOf: string
	items: BirFilingReminderItem[]
}

export function useBirFilingRemindersQuery(enabled = true) {
	return useQuery({
		queryKey: ["bir-filing", "reminders"],
		enabled,
		staleTime: 60_000,
		queryFn: async (): Promise<BirFilingReminderList> => {
			const response = await fetch("/api/v1/bir-filing/reminders", {
				cache: "no-store",
			})
			if (!response.ok) throw new Error("Unable to load BIR filing reminders.")
			return (await response.json()) as BirFilingReminderList
		},
	})
}
