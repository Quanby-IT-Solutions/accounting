"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"

import {
	LOCAL_HOLIDAY_SCOPES,
	type AdjustedDeadlineResult,
} from "@repo/contracts/bir-deadline-adjustments"

import { useSetupProgress } from "@/app/(site)/(workspace)/accounting/components/setup-onboarding-context"

export function BirDeadlinePreview({ formType }: { formType: string }) {
	const { state } = useSetupProgress()
	const [periodStart, setStart] = useState("")
	const [periodEnd, setEnd] = useState("")
	const [filingChannel, setChannel] = useState("unknown")
	const [efpsGroup, setGroup] = useState("")
	const [locality, setLocality] = useState("")
	const [outage, setOutage] = useState("unknown")
	const [yearEnd, setYearEnd] = useState("12")
	const fiscalAllowed = ["2550Q", "2551Q", "1702Q", "1702-EX", "1702-RT", "1702-MX"].includes(
		formType
	)
	const query = useQuery({
		queryKey: [
			"bir-deadline",
			state.companyId,
			state.registeredBirForms,
			formType,
			periodStart,
			periodEnd,
			filingChannel,
			yearEnd,
			efpsGroup,
			outage,
			locality,
		],
		enabled: Boolean(state.companyId && periodStart && periodEnd),
		retry: false,
		staleTime: 0,
		queryFn: async ({ signal }) => {
			const params = new URLSearchParams({
				formType,
				periodStart,
				periodEnd,
				filingChannel,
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
			return payload as AdjustedDeadlineResult
		},
	})
	return (
		<section
			aria-label="Filing deadline calculator"
			className="m-4 space-y-3 rounded-xl border p-4"
		>
			<h2 className="font-semibold">Filing deadline — {formType}</h2>
			<p className="text-muted-foreground text-sm">
				Select the return period and filing channel. Adjustments use the 2026–2027 declared national
				holidays, selected local holidays and listed BIR extensions.
			</p>
			<div className="flex flex-wrap gap-4">
				<label className="grid gap-1 text-sm">
					Local holiday scope (preview)
					<select
						className="bg-background rounded border p-2"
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
					<span className="text-muted-foreground">
						Select the applicable filing/payment location. Listed holidays only; company settings
						are unchanged.
					</span>
				</label>
				<label className="grid gap-1 text-sm">
					Period start
					<input
						className="rounded border p-2"
						type="date"
						value={periodStart}
						onChange={e => setStart(e.target.value)}
					/>
				</label>
				<label className="grid gap-1 text-sm">
					Period end
					<input
						className="rounded border p-2"
						type="date"
						value={periodEnd}
						onChange={e => setEnd(e.target.value)}
					/>
				</label>
				<label className="grid gap-1 text-sm">
					Filing channel
					<select
						className="bg-background rounded border p-2"
						value={filingChannel}
						onChange={e => setChannel(e.target.value)}
					>
						<option value="unknown">Select channel</option>
						<option value="non_efps">Non-eFPS / eBIRForms</option>
						<option value="efps">eFPS</option>
					</select>
				</label>
				{filingChannel === "efps" && ["1601-C", "0619-E", "0619-F"].includes(formType) ? (
					<label className="grid gap-1 text-sm">
						eFPS industry group
						<select
							className="bg-background rounded border p-2"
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
						<span className="text-muted-foreground">
							Use your registered group. NGA schedules require separate review.
						</span>
					</label>
				) : null}
				{filingChannel === "non_efps" &&
				["2026-07-31", "2026-06-30", "2026-04-30"].includes(periodEnd) ? (
					<label className="grid gap-1 text-sm">
						Affected by August 2026 eBIRForms outage?
						<select
							className="bg-background rounded border p-2"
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
					<label className="grid gap-1 text-sm">
						Year-end month
						<select
							className="bg-background rounded border p-2"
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
			<div aria-live="polite" className="text-sm">
				{query.isFetching ? (
					<p>Calculating…</p>
				) : query.error ? (
					<p role="alert">{query.error.message}</p>
				) : query.data ? (
					<>
						<p className="font-medium">
							{query.data.baseDueDate
								? `Base filing deadline: ${query.data.baseDueDate}`
								: query.data.status === "not_applicable"
									? "Period not applicable"
									: "Needs review"}
						</p>
						{query.data.adjustedDueDate ? (
							<p className="font-semibold">
								Adjusted filing deadline: {query.data.adjustedDueDate}
								{query.data.status === "needs_review" ? " — provisional; needs review" : ""}
							</p>
						) : null}
						{query.data.paymentDueDate ? (
							<p>
								eFPS payment deadline: {query.data.paymentDueDate}
								{query.data.status === "needs_review" ? " — provisional" : ""}
							</p>
						) : null}
						{query.data.status === "needs_review" ? <p role="status">Needs review</p> : null}
						<p>{query.data.rule}</p>
						{query.data.adjustments.length ? (
							<details className="mt-2">
								<summary className="cursor-pointer">Why the dates changed</summary>
								<ul className="list-disc space-y-1 pl-5">
									{query.data.adjustments.map((step, index) => (
										<li key={index}>
											{step.appliesTo === "filing" ? "Filing" : "Payment"}: {step.from} → {step.to}.{" "}
											{step.reason}{" "}
											<a className="underline" href={step.source} target="_blank" rel="noreferrer">
												Source
											</a>
										</li>
									))}
								</ul>
							</details>
						) : null}
						<ul className="text-muted-foreground mt-2 list-disc pl-5">
							{query.data.warnings.map(warning => (
								<li key={warning}>{warning}</li>
							))}
						</ul>
						<p className="text-muted-foreground mt-2">
							Rules checked through {query.data.checkedThrough}. Company RDO:{" "}
							{query.data.companyRdo ?? "not available"}. Preview only; company settings and returns
							are not saved.
						</p>
						<p className="text-muted-foreground mt-1">{query.data.explanation}</p>
						{query.data.source ? (
							<a className="underline" href={query.data.source} target="_blank" rel="noreferrer">
								BIR rule source
							</a>
						) : null}
					</>
				) : (
					<p>Enter both period dates to calculate.</p>
				)}
			</div>
		</section>
	)
}
