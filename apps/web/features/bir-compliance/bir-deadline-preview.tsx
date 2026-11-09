"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"

import {
	LOCAL_HOLIDAY_SCOPES,
	type AdjustedDeadlineResult,
} from "@repo/contracts/bir-deadline-adjustments"

import { useAuth } from "@/services/better-auth/context/auth-provider"
import { useSetupProgress } from "@/app/(site)/(workspace)/accounting/components/setup-onboarding-context"

import styles from "./bir-deadline-preview.module.css"

const CHANNEL_LABELS: Record<string, string> = {
	non_efps: "eBIRForms / non-eFPS",
	efps: "eFPS",
}

function formatDeadline(value: string) {
	return new Intl.DateTimeFormat("en-PH", {
		timeZone: "Asia/Manila",
		month: "long",
		day: "numeric",
		year: "numeric",
	}).format(new Date(`${value}T00:00:00+08:00`))
}

export function BirDeadlinePreview({ formType }: { formType: string }) {
	const { state } = useSetupProgress()
	const { session, isLoading } = useAuth()
	const annual = formType === "1701"
	const [taxYear, setTaxYear] = useState(() =>
		new Intl.DateTimeFormat("en", { timeZone: "Asia/Manila", year: "numeric" }).format(new Date())
	)
	const [periodStart, setStart] = useState("")
	const [periodEnd, setEnd] = useState("")
	const [filingChannel, setChannel] = useState("unknown")
	const [efpsGroup, setGroup] = useState("")
	const [locality, setLocality] = useState("")
	const [outage, setOutage] = useState("unknown")
	const [yearEnd, setYearEnd] = useState("12")
	const validYear = /^\d{4}$/.test(taxYear) && Number(taxYear) >= 1900 && Number(taxYear) <= 9998
	const start = annual ? (validYear ? `${taxYear}-01-01` : "") : periodStart
	const end = annual ? (validYear ? `${taxYear}-12-31` : "") : periodEnd
	const fiscalAllowed = ["2550Q", "2551Q", "1702Q", "1702-EX", "1702-RT", "1702-MX"].includes(
		formType
	)
	const query = useQuery({
		queryKey: [
			"bir-deadline",
			state.companyId,
			session?.user?.id,
			state.registeredBirForms,
			formType,
			annual,
			fiscalAllowed,
			start,
			end,
			filingChannel,
			yearEnd,
			efpsGroup,
			outage,
			locality,
		],
		enabled: Boolean(state.companyId && session?.user?.id && !isLoading && start && end),
		retry: false,
		staleTime: 0,
		queryFn: async ({ signal }) => {
			const channels =
				annual && filingChannel === "unknown" ? ["non_efps", "efps"] : [filingChannel]
			return Promise.all(
				channels.map(async channel => {
					const params = new URLSearchParams({
						formType,
						periodStart: start,
						periodEnd: end,
						filingChannel: channel,
						fiscalYearEndMonth: fiscalAllowed ? yearEnd : "12",
						ebirFormsOutageAffected: outage,
						...(locality ? { locality } : {}),
						...(efpsGroup ? { efpsGroup } : {}),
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
					return { channel, deadline: payload as AdjustedDeadlineResult }
				})
			)
		},
	})
	return (
		<section aria-label="Filing deadline calculator" className={styles.panel}>
			<h2 className={styles.title}>Filing deadline — {formType}</h2>
			<p className={styles.description}>
				{annual
					? "Select a tax year to see the annual filing deadline. Both filing channels are shown until you choose one."
					: "Select the return period and filing channel. Adjustments use the 2026–2027 declared national holidays, selected local holidays and listed BIR extensions."}
			</p>
			<div className={`${styles.fields} ${annual ? styles.annualFields : ""}`}>
				{annual && (
					<label className={styles.field}>
						Tax year
						<input
							className={styles.control}
							type="number"
							min={1900}
							max={9998}
							step={1}
							value={taxYear}
							onChange={event => setTaxYear(event.target.value)}
						/>
						<span className={styles.hint}>
							{validYear ? `January 1–December 31, ${taxYear}` : "Enter a year from 1900 to 9998."}
						</span>
					</label>
				)}
				<label className={styles.field}>
					Local holiday scope (preview)
					<select
						className={styles.control}
						value={locality}
						onChange={e => setLocality(e.target.value)}
					>
						<option value="">Not selected / locality not listed</option>
						{LOCAL_HOLIDAY_SCOPES.map(scope => (
							<option key={scope.id} value={scope.id}>
								{scope.label}
							</option>
						))}
					</select>
					<span className={styles.hint}>
						Select the applicable filing/payment location. Listed holidays only; company settings
						are unchanged.
					</span>
				</label>
				{!annual && (
					<label className={styles.field}>
						Period start
						<input
							className={styles.control}
							type="date"
							value={periodStart}
							onChange={e => setStart(e.target.value)}
						/>
					</label>
				)}
				{!annual && (
					<label className={styles.field}>
						Period end
						<input
							className={styles.control}
							type="date"
							value={periodEnd}
							onChange={e => setEnd(e.target.value)}
						/>
					</label>
				)}
				<label className={styles.field}>
					Filing channel
					<select
						className={styles.control}
						value={filingChannel}
						onChange={e => setChannel(e.target.value)}
					>
						<option value="unknown">{annual ? "Both filing channels" : "Select channel"}</option>
						<option value="non_efps">Non-eFPS / eBIRForms</option>
						<option value="efps">eFPS</option>
					</select>
				</label>
				{filingChannel === "efps" && ["1601-C", "0619-E", "0619-F"].includes(formType) ? (
					<label className={styles.field}>
						eFPS industry group
						<select
							className={styles.control}
							value={efpsGroup}
							onChange={e => setGroup(e.target.value)}
						>
							<option value="">Select verified group (A-E)</option>
							{["A", "B", "C", "D", "E"].map(group => (
								<option key={group} value={group}>
									Group {group}
								</option>
							))}
						</select>
						<span className={styles.hint}>
							Use your registered group. NGA schedules require separate review.
						</span>
					</label>
				) : null}
				{filingChannel === "non_efps" &&
				["2026-07-31", "2026-06-30", "2026-04-30"].includes(end) ? (
					<label className={styles.field}>
						Affected by August 2026 eBIRForms outage?
						<select
							className={styles.control}
							value={outage}
							onChange={e => setOutage(e.target.value)}
						>
							<option value="unknown">Not confirmed</option>
							<option value="yes">Yes</option>
							<option value="no">No</option>
						</select>
					</label>
				) : null}
				{fiscalAllowed ? (
					<label className={styles.field}>
						Year-end month
						<select
							className={styles.control}
							value={yearEnd}
							onChange={e => setYearEnd(e.target.value)}
						>
							{Array.from({ length: 12 }, (_, i) => (
								<option key={i} value={i + 1}>
									{i + 1}
									{i === 11 ? " — Calendar year" : ""}
								</option>
							))}
						</select>
					</label>
				) : null}
			</div>
			<div aria-live="polite" aria-atomic="true" className={styles.result}>
				{!start || !end ? (
					<p>
						{annual
							? "Enter a valid tax year to calculate the deadline."
							: "Enter both period dates to calculate."}
					</p>
				) : query.isFetching ? (
					<p>Calculating…</p>
				) : query.error ? (
					<div role="alert">
						<p>{query.error.message}</p>
						<button type="button" className={styles.retry} onClick={() => void query.refetch()}>
							Retry deadline
						</button>
					</div>
				) : query.data ? (
					<div className={annual ? styles.deadlineGrid : undefined}>
						{query.data.map(({ channel, deadline }) => (
							<div key={channel} className={annual ? styles.deadlineCard : undefined}>
								{annual && (
									<>
										<p className={styles.channel}>{CHANNEL_LABELS[channel]}</p>
										<p className={styles.deadlineDate}>
											{deadline.adjustedDueDate || deadline.baseDueDate ? (
												<time dateTime={(deadline.adjustedDueDate ?? deadline.baseDueDate)!}>
													{formatDeadline((deadline.adjustedDueDate ?? deadline.baseDueDate)!)}
												</time>
											) : deadline.status === "not_applicable" ? (
												"Not applicable"
											) : (
												"Date needs review"
											)}
										</p>
										{deadline.status === "needs_review" && (
											<p className={styles.hint}>
												{deadline.adjustedDueDate
													? "Provisional — verify applicability"
													: deadline.baseDueDate
														? "Statutory date only — calendar adjustments need review"
														: deadline.explanation}
											</p>
										)}
									</>
								)}
								<details open={!annual} className={styles.details}>
									<summary>
										{annual ? "Deadline details and BIR sources" : "Filing deadline details"}
									</summary>
									<p className="font-medium">
										{deadline.baseDueDate
											? `Base filing deadline: ${deadline.baseDueDate}`
											: deadline.status === "not_applicable"
												? "Period not applicable"
												: "Needs review"}
									</p>
									{deadline.adjustedDueDate ? (
										<p className="font-semibold">
											Adjusted filing deadline: {deadline.adjustedDueDate}
											{deadline.status === "needs_review" ? " — provisional; needs review" : ""}
										</p>
									) : null}
									{deadline.paymentDueDate ? (
										<p>
											eFPS payment deadline: {deadline.paymentDueDate}
											{deadline.status === "needs_review" ? " — provisional" : ""}
										</p>
									) : null}
									{deadline.status === "needs_review" ? <p role="status">Needs review</p> : null}
									<p>{deadline.rule}</p>
									{deadline.adjustments.length ? (
										<details className="mt-2">
											<summary className="cursor-pointer">Why the dates changed</summary>
											<ul className="list-disc space-y-1 pl-5">
												{deadline.adjustments.map((step, index) => (
													<li key={index}>
														{step.appliesTo === "filing" ? "Filing" : "Payment"}: {step.from} →{" "}
														{step.to}. {step.reason}{" "}
														<a
															className="underline"
															href={step.source}
															target="_blank"
															rel="noreferrer"
														>
															Source
														</a>
													</li>
												))}
											</ul>
										</details>
									) : null}
									<ul className="text-muted-foreground mt-2 list-disc pl-5">
										{deadline.warnings.map(warning => (
											<li key={warning}>{warning}</li>
										))}
									</ul>
									<p className="text-muted-foreground mt-2">
										Rules checked through {deadline.checkedThrough}. Company RDO:{" "}
										{deadline.companyRdo ?? "not available"}. Preview only; company settings and
										returns are not saved.
									</p>
									<p className="text-muted-foreground mt-1">{deadline.explanation}</p>
									{deadline.source ? (
										<a
											className="underline"
											href={deadline.source}
											target="_blank"
											rel="noreferrer"
										>
											BIR rule source
										</a>
									) : null}
								</details>
							</div>
						))}
					</div>
				) : (
					<p role="status">Loading the filing deadline…</p>
				)}
			</div>
		</section>
	)
}
