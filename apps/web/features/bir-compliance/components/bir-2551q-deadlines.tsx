"use client"

import { useQuery } from "@tanstack/react-query"

import {
	LOCAL_HOLIDAY_SCOPES,
	type AdjustedDeadlineResult,
} from "@repo/contracts/bir-deadline-adjustments"

import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { useAuth } from "@/services/better-auth/context/auth-provider"
import { useSetupProgress } from "@/app/(site)/(workspace)/accounting/components/setup-onboarding-context"

import type { Bir2551QPeriod } from "../lib/2551q-period"

export function format2551QDate(value: string) {
	return new Intl.DateTimeFormat("en-PH", {
		timeZone: "Asia/Manila",
		month: "long",
		day: "numeric",
		year: "numeric",
	}).format(new Date(`${value}T00:00:00+08:00`))
}

const CHANNELS = [
	{ value: "non_efps", label: "eBIRForms / non-eFPS" },
	{ value: "efps", label: "eFPS" },
] as const

export function Bir2551QDeadlines({
	period,
	revision = 0,
	fiscalYearEndMonth = 12,
	locality,
	onLocalityChange,
}: {
	period: Bir2551QPeriod | null
	revision?: number
	fiscalYearEndMonth?: number
	locality: string
	onLocalityChange: (value: string) => void
}) {
	const { state } = useSetupProgress()
	const { session, isLoading } = useAuth()
	const periodStart = period?.periodStart
	const periodEnd = period?.periodEnd
	const query = useQuery({
		queryKey: [
			"bir-2551q-deadlines",
			state.companyId,
			session?.user?.id,
			state.registeredBirForms,
			periodStart,
			periodEnd,
			fiscalYearEndMonth,
			locality,
			revision,
		],
		enabled: Boolean(period && state.companyId && session?.user?.id && !isLoading),
		retry: false,
		staleTime: 60_000,
		queryFn: async ({ signal }) => {
			if (!periodStart || !periodEnd) throw new Error("Choose a valid return year and quarter.")
			return Promise.all(
				CHANNELS.map(async channel => {
					const params = new URLSearchParams({
						formType: "2551Q",
						periodStart,
						periodEnd,
						filingChannel: channel.value,
						fiscalYearEndMonth: String(fiscalYearEndMonth),
						...(locality ? { locality } : {}),
					})
					const response = await fetch(`/api/v1/bir-filing/deadline?${params}`, {
						signal,
						cache: "no-store",
					})
					const payload = await response.json()
					if (!response.ok)
						throw new Error(
							typeof payload.message === "string"
								? payload.message
								: "Unable to calculate the filing deadline."
						)
					return { ...channel, deadline: payload as AdjustedDeadlineResult }
				})
			)
		},
	})
	const today = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Manila",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(new Date())

	return (
		<section aria-label="2551Q filing deadlines" className="space-y-3 rounded-xl border p-4 sm:p-5">
			<div>
				<h2 className="font-semibold">Filing deadline{period ? ` — ${period.label}` : ""}</h2>
				<p className="text-muted-foreground mt-1 text-sm">
					Use the date for your filing channel. The deadline updates with the return period above.
				</p>
			</div>
			<div aria-live="polite" aria-atomic="true">
				{!period ? (
					<p className="text-muted-foreground text-sm">
						Enter a valid year and quarter to see the filing deadline.
					</p>
				) : query.isError ? (
					<div role="alert" className="text-destructive flex flex-wrap items-center gap-3 text-sm">
						<p>{query.error.message}</p>
						<Button variant="outline" size="sm" onClick={() => void query.refetch()}>
							Retry deadline
						</Button>
					</div>
				) : !query.data ? (
					<p role="status" className="text-muted-foreground text-sm">
						Loading the filing deadlines…
					</p>
				) : (
					<div className="grid gap-3 sm:grid-cols-2">
						{query.data.map(({ value, label, deadline }) => {
							const due = deadline.adjustedDueDate
							return (
								<div key={value} className="bg-muted/25 min-w-0 space-y-2 rounded-lg border p-4">
									<p className="text-muted-foreground text-sm font-medium">{label}</p>
									<p className="text-xl font-semibold tabular-nums">
										{due
											? format2551QDate(due)
											: deadline.status === "not_applicable"
												? "Not applicable"
												: "Date needs review"}
									</p>
									<div className="flex flex-wrap gap-2">
										{due && due < today && <Badge variant="outline">Past deadline</Badge>}
										{deadline.status === "needs_review" && (
											<Badge variant="outline">Provisional — verify applicability</Badge>
										)}
									</div>
									{!due && <p className="text-sm">{deadline.explanation}</p>}
									{deadline.adjustments
										.filter(step => step.appliesTo === "filing")
										.map((step, index) => (
											<p key={index} className="text-muted-foreground text-sm">
												{step.reason}.{" "}
												<a
													href={step.source}
													target="_blank"
													rel="noreferrer"
													className="underline underline-offset-2"
												>
													BIR source
												</a>
											</p>
										))}
								</div>
							)
						})}
					</div>
				)}
			</div>
			<details className="text-sm">
				<summary className="text-muted-foreground cursor-pointer">
					Deadline rules and local holidays
				</summary>
				<div className="mt-3 space-y-3">
					<label className="flex max-w-md flex-col gap-1.5">
						Local holiday scope
						<select
							aria-label="2551Q local holiday scope"
							className="border-input bg-background h-9 rounded-md border px-3 text-sm"
							value={locality}
							onChange={event => onLocalityChange(event.target.value)}
						>
							<option value="">National calendar / locality not listed</option>
							{LOCAL_HOLIDAY_SCOPES.map(scope => (
								<option key={scope.id} value={scope.id}>
									{scope.label}
								</option>
							))}
						</select>
					</label>
					{query.data?.map(({ value, label, deadline }) => (
						<div key={value} className="space-y-1">
							<p className="font-medium">
								{label}: {deadline.rule}
							</p>
							{deadline.baseDueDate && (
								<p>Base deadline: {format2551QDate(deadline.baseDueDate)}.</p>
							)}
							<p>{deadline.explanation}</p>
							<ul className="text-muted-foreground list-disc space-y-1 pl-5">
								{deadline.warnings.map(warning => (
									<li key={warning}>{warning}</li>
								))}
							</ul>
							<p className="text-muted-foreground">
								Rules checked through {deadline.checkedThrough}. Company RDO:{" "}
								{deadline.companyRdo ?? "not configured"}.
							</p>
							{deadline.source && (
								<a
									href={deadline.source}
									target="_blank"
									rel="noreferrer"
									className="underline underline-offset-2"
								>
									BIR filing rule
								</a>
							)}
						</div>
					))}
				</div>
			</details>
		</section>
	)
}
