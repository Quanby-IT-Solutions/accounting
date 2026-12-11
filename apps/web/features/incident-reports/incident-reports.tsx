"use client"

import { useRef, useState, type FormEvent } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { WorkspacePageSkeleton } from "@/core/components/loading/workspace-page-skeleton"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { Textarea } from "@/core/components/ui/textarea"
import { orpc } from "@/services/orpc/client"

const categories = {
	security: "Security or privacy",
	integrity: "Record integrity",
	availability: "Service availability",
	transmission: "Transmission",
	other: "Other",
} as const

const severities = {
	low: "Low",
	moderate: "Moderate",
	high: "High",
	critical: "Critical",
} as const
type Progress = { id: string; stage: "assessment" | "containment" }

const signalLabels = {
	"document-archive": ["Archive processing failure", "Document created"],
	"buyer-delivery": ["Buyer email delivery failure", "Delivery failed"],
	"legacy-eis-rejection": ["Legacy EIS certification rejection", "Attempt completed"],
	"legacy-eis-retry": ["Legacy EIS certification retry required", "Attempt completed"],
	"legacy-eis-review": ["Legacy EIS certification attempt needs review", "Attempt completed"],
	"legacy-eis-integrity": ["Legacy EIS certification integrity check failed", "Attempt completed"],
	"legacy-eis-configuration": ["Legacy EIS certification configuration issue", "Attempt completed"],
	"reported-critical-incident": ["Reported critical incident", "Assessment recorded"],
} as const

const manila = new Intl.DateTimeFormat("en-PH", {
	dateStyle: "medium",
	timeStyle: "short",
	timeZone: "Asia/Manila",
})

function readFields(form: HTMLFormElement) {
	const data = new FormData(form)
	return (key: string) => String(data.get(key) ?? "").trim()
}

function timeAsIso(value: string) {
	return new Date(`${value}:00+08:00`).toISOString()
}

function TextField({ name, label, maxLength }: { name: string; label: string; maxLength: number }) {
	return (
		<label className="block space-y-1 text-sm">
			<span className="font-medium">{label}</span>
			<Textarea name={name} required maxLength={maxLength} />
		</label>
	)
}

function TimeField({ name, label }: { name: string; label: string }) {
	return (
		<label className="block space-y-1 text-sm">
			<span className="font-medium">{label}</span>
			<Input name={name} type="datetime-local" required />
		</label>
	)
}

function downloadDraft(id: string, lines: string[]) {
	const url = URL.createObjectURL(
		new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" })
	)
	const link = document.createElement("a")
	link.href = url
	link.download = `incident-report-${id}.txt`
	link.click()
	window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function IncidentReports({ companyId, userId }: { companyId: string; userId: string }) {
	const [beforeId, setBeforeId] = useState<string>()
	const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>()
	const [resolving, setResolving] = useState<string>()
	const [progressForm, setProgressForm] = useState<Progress>()
	const inFlight = useRef(false)
	const submission = useRef<{ fingerprint: string; requestId: string } | null>(null)
	const queryClient = useQueryClient()
	const queryKey = ["incident-reports", userId, companyId] as const
	const signalsKey = ["incident-report-signals", userId, companyId] as const
	const list = useQuery({
		...orpc.incidentReports.list.queryOptions({ input: { companyId, beforeId } }),
		queryKey: [...queryKey, beforeId ?? "latest"],
		retry: false,
	})
	const signals = useQuery({
		...orpc.incidentReports.signals.queryOptions({ input: { companyId } }),
		queryKey: signalsKey,
		retry: false,
	})
	const create = useMutation(orpc.incidentReports.create.mutationOptions())
	const resolve = useMutation(orpc.incidentReports.resolve.mutationOptions())
	const progress = useMutation({
		...orpc.incidentReports.progress.mutationOptions(),
		networkMode: "always",
		retry: false,
	})

	async function submitIncident(event: FormEvent<HTMLFormElement>, resolvingId?: string) {
		event.preventDefault()
		if (inFlight.current) return
		inFlight.current = true
		setFeedback(undefined)
		const form = event.currentTarget
		const field = readFields(form)
		try {
			if (resolvingId) {
				const recordedContainment = list.data?.entries.find(
					entry => entry.id === resolvingId
				)?.containedAt
				await resolve.mutateAsync({
					companyId,
					id: resolvingId,
					containedAt: recordedContainment ?? timeAsIso(field("containedAt")),
					resolvedAt: timeAsIso(field("resolvedAt")),
					correctiveAction: field("correctiveAction"),
					prevention: field("prevention"),
				})
				setResolving(undefined)
				setFeedback({ text: `Resolution recorded for incident #${resolvingId}.` })
			} else {
				const category = field("category")
				if (!Object.hasOwn(categories, category)) throw new Error("Choose an incident category.")
				const input = {
					category: category as keyof typeof categories,
					nature: field("nature"),
					affectedSystems: field("affectedSystems"),
					discoveredAt: timeAsIso(field("discoveredAt")),
				}
				const fingerprint = JSON.stringify(input)
				if (submission.current?.fingerprint !== fingerprint) {
					submission.current = { fingerprint, requestId: crypto.randomUUID() }
				}
				const saved = await create.mutateAsync({
					...input,
					companyId,
					requestId: submission.current.requestId,
				})
				submission.current = null
				setBeforeId(undefined)
				setFeedback({ text: `Incident #${saved.id} recorded.` })
			}
			form.reset()
			await Promise.all([
				queryClient.invalidateQueries({ queryKey }),
				queryClient.invalidateQueries({ queryKey: signalsKey }),
			])
		} catch (error) {
			setFeedback({
				text: error instanceof Error ? error.message : "Could not save this incident.",
				error: true,
			})
		} finally {
			inFlight.current = false
		}
	}

	async function submitProgress(event: FormEvent<HTMLFormElement>, { id, stage }: Progress) {
		event.preventDefault()
		if (inFlight.current) return
		inFlight.current = true
		setFeedback(undefined)
		const field = readFields(event.currentTarget)
		try {
			if (stage === "assessment") {
				const severity = field("severity")
				if (!Object.hasOwn(severities, severity)) throw new Error("Choose a severity.")
				await progress.mutateAsync({
					id,
					companyId,
					entry: {
						stage,
						severity: severity as keyof typeof severities,
						investigationFindings: field("investigationFindings"),
						investigationReference: field("investigationReference") || undefined,
					},
				})
			} else {
				await progress.mutateAsync({
					id,
					companyId,
					entry: {
						stage,
						containedAt: timeAsIso(field("containedAt")),
						containmentAction: field("containmentAction"),
					},
				})
			}
			setProgressForm(undefined)
			await Promise.all([
				queryClient.invalidateQueries({ queryKey }),
				queryClient.invalidateQueries({ queryKey: signalsKey }),
			])
			setFeedback({
				text: `${stage === "assessment" ? "Assessment" : "Containment"} recorded for incident #${id}.`,
			})
		} catch (error) {
			setFeedback({
				text: error instanceof Error ? error.message : "Could not save this incident update.",
				error: true,
			})
		} finally {
			inFlight.current = false
		}
	}

	const busy = create.isPending || resolve.isPending || progress.isPending
	return (
		<main className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
			<header>
				<h1 className="text-2xl font-semibold tracking-tight">Incident Reports</h1>
				<p className="text-muted-foreground mt-1 text-sm">
					Record incidents in the current workspace and download written report drafts for review.
					Enter all times in Philippine time.
				</p>
			</header>
			<section className="space-y-3 rounded-xl border p-4" aria-busy={signals.isPending}>
				<h2 className="font-semibold">Incident signals for review</h2>
				{signals.isPending ? (
					<div className="bg-muted h-8 w-full animate-pulse rounded motion-reduce:animate-none" />
				) : null}
				{signals.isError ? (
					<div className="flex items-center gap-2">
						<p role="alert" className="text-destructive text-sm">
							Could not load detected issues.
						</p>
						<Button variant="outline" onClick={() => void signals.refetch()}>
							Retry
						</Button>
					</div>
				) : null}
				{signals.data?.length === 0 ? (
					<p className="text-muted-foreground text-sm">
						No incident signals found in this workspace.
					</p>
				) : null}
				{signals.data?.length ? (
					<>
						<p className="text-muted-foreground text-sm">
							Use the source reference when documenting the investigation.
						</p>
						<ul className="max-h-56 divide-y overflow-auto text-sm">
							{signals.data.map(signal => {
								const [title, dateLabel] = signalLabels[signal.source]
								return (
									<li key={signal.reference} className="space-y-1 py-2">
										<p className="font-medium">{title}</p>
										<p className="text-muted-foreground break-all">
											{signal.reference} · {dateLabel} {manila.format(new Date(signal.sourceAt))}
										</p>
									</li>
								)
							})}
						</ul>
					</>
				) : null}
			</section>
			<form onSubmit={submitIncident} className="space-y-4 rounded-xl border p-4">
				<h2 className="font-semibold">Record an incident</h2>
				<div className="grid gap-4 sm:grid-cols-2">
					<div className="space-y-1">
						<Label htmlFor="incident-category">Category</Label>
						<select
							id="incident-category"
							name="category"
							className="h-9 w-full rounded-md border px-2 text-sm"
							required
							defaultValue=""
						>
							<option value="" disabled>
								Choose a category
							</option>
							{Object.entries(categories).map(([value, name]) => (
								<option key={value} value={value}>
									{name}
								</option>
							))}
						</select>
						<p className="text-muted-foreground text-xs">
							Use Security or privacy for cybersecurity events, vulnerabilities, unauthorized
							disclosures, and breaches.
						</p>
					</div>
					<TimeField name="discoveredAt" label="Discovered at" />
				</div>
				<TextField name="nature" label="Nature of the incident" maxLength={2000} />
				<TextField name="affectedSystems" label="Affected systems" maxLength={1000} />
				<Button type="submit" disabled={!list.isSuccess || busy}>
					Record incident
				</Button>
			</form>
			{feedback ? (
				<p
					role={feedback.error ? "alert" : "status"}
					className={feedback.error ? "text-destructive text-sm" : "text-sm"}
				>
					{feedback.text}
				</p>
			) : null}
			<section className="space-y-3">
				<h2 className="font-semibold">Incident history</h2>
				{list.isPending ? (
					<WorkspacePageSkeleton pathname="/accounting/incident-reports" contentOnly />
				) : null}
				{list.isError ? (
					<div className="flex items-center gap-2">
						<p role="alert" className="text-destructive text-sm">
							{list.error.message}
						</p>
						<Button variant="outline" onClick={() => void list.refetch()}>
							Retry
						</Button>
					</div>
				) : null}
				{list.data?.entries.length === 0 ? <p className="text-sm">No incidents recorded.</p> : null}
				{list.data?.entries.map(entry => {
					const category = entry.category ? categories[entry.category] : "Unclassified"
					const facts = [
						[
							"Discovered",
							entry.discoveredAt ? manila.format(new Date(entry.discoveredAt)) : "Unrecorded",
						],
						[
							"24-hour reporting deadline",
							entry.reportingDeadline
								? manila.format(new Date(entry.reportingDeadline))
								: "Discovery time required",
						],
						[
							"Contained",
							entry.containedAt ? manila.format(new Date(entry.containedAt)) : "Unrecorded",
						],
						["Resolved", entry.resolvedAt ? manila.format(new Date(entry.resolvedAt)) : "Open"],
					]
					const assessment = [
						[
							"Severity",
							entry.assessmentSeverity ? severities[entry.assessmentSeverity] : "Unassessed",
						],
						["Investigation findings", entry.investigationFindings],
						["Evidence reference", entry.investigationReference],
						["Containment action", entry.containmentAction],
					]
					return (
						<article key={entry.id} className="space-y-3 rounded-xl border p-4 text-sm">
							<h3 className="font-semibold">
								Incident #{entry.id} · {category}
							</h3>
							<p className="whitespace-pre-wrap break-words">{entry.nature}</p>
							<p className="whitespace-pre-wrap break-words">
								Affected systems · {entry.affectedSystems}
							</p>
							<dl className="grid gap-2 sm:grid-cols-2">
								{facts.map(([label, value]) => (
									<div key={label}>
										<dt className="text-muted-foreground">{label}</dt>
										<dd>{value}</dd>
									</div>
								))}
							</dl>
							<dl className="grid gap-2 sm:grid-cols-2">
								{assessment.map(([label, value]) =>
									value ? (
										<div key={label}>
											<dt className="text-muted-foreground">{label}</dt>
											<dd className="whitespace-pre-wrap break-words">{value}</dd>
										</div>
									) : null
								)}
							</dl>
							{entry.resolvedAt ? (
								<dl className="space-y-2">
									<dt className="font-medium">Corrective action</dt>
									<dd className="whitespace-pre-wrap break-words">
										{entry.correctiveAction || "Unrecorded"}
									</dd>
									<dt className="font-medium">Recurrence prevention</dt>
									<dd className="whitespace-pre-wrap break-words">
										{entry.prevention || "Unrecorded"}
									</dd>
								</dl>
							) : null}
							<div className="flex flex-wrap gap-2">
								<Button
									variant="outline"
									onClick={() =>
										downloadDraft(entry.id, [
											`Incident report draft #${entry.id}`,
											`Workspace ${companyId}`,
											`Category · ${category}`,
											...facts.map(([label, value]) => `${label} · ${value} (Philippine time)`),
											"",
											"Nature of the incident",
											entry.nature,
											"",
											"Affected systems",
											entry.affectedSystems,
											"",
											...assessment.map(([label, value]) => `${label} · ${value ?? "Unrecorded"}`),
											"",
											"Corrective action",
											entry.correctiveAction || "Pending",
											"",
											"Recurrence prevention",
											entry.prevention || "Pending",
										])
									}
								>
									Download report draft
								</Button>
								{!entry.resolvedAt && (
									<Button
										variant="outline"
										disabled={busy}
										onClick={() => {
											setResolving(undefined)
											setProgressForm({ id: entry.id, stage: "assessment" })
										}}
									>
										{entry.assessmentSeverity ? "Update assessment" : "Record assessment"}
									</Button>
								)}
								{!entry.resolvedAt && !entry.containedAt && (
									<Button
										variant="outline"
										disabled={busy}
										onClick={() => {
											setResolving(undefined)
											setProgressForm({ id: entry.id, stage: "containment" })
										}}
									>
										Record containment
									</Button>
								)}
								{!entry.resolvedAt && resolving !== entry.id ? (
									<Button
										variant="outline"
										disabled={busy}
										onClick={() => {
											setProgressForm(undefined)
											setResolving(entry.id)
										}}
									>
										Record resolution
									</Button>
								) : null}
							</div>
							{progressForm?.id === entry.id && !entry.resolvedAt ? (
								<form
									key={progressForm.stage}
									onSubmit={event => void submitProgress(event, progressForm)}
									className="space-y-3"
								>
									{progressForm.stage === "assessment" ? (
										<>
											<label className="block space-y-1">
												<span className="font-medium">Severity</span>
												<select
													name="severity"
													className="h-9 w-full rounded-md border px-2 text-sm"
													required
													defaultValue={entry.assessmentSeverity ?? ""}
												>
													<option value="" disabled>
														Choose a severity
													</option>
													{Object.entries(severities).map(([value, label]) => (
														<option key={value} value={value}>
															{label}
														</option>
													))}
												</select>
											</label>
											<label className="block space-y-1">
												<span className="font-medium">Investigation findings</span>
												<Textarea
													name="investigationFindings"
													required
													maxLength={3000}
													defaultValue={entry.investigationFindings ?? ""}
												/>
											</label>
											<label className="block space-y-1">
												<span className="font-medium">Internal evidence reference (optional)</span>
												<Input
													name="investigationReference"
													maxLength={100}
													pattern={"[A-Za-z0-9][A-Za-z0-9._\\-]{0,99}"}
													defaultValue={entry.investigationReference ?? ""}
												/>
											</label>
										</>
									) : (
										<>
											<TimeField name="containedAt" label="Contained at" />
											<TextField
												name="containmentAction"
												label="Containment action"
												maxLength={3000}
											/>
										</>
									)}
									<div className="flex gap-2">
										<Button type="submit" disabled={busy}>
											{progressForm.stage === "assessment" ? "Save assessment" : "Save containment"}
										</Button>
										<Button
											type="button"
											variant="outline"
											onClick={() => setProgressForm(undefined)}
										>
											Cancel
										</Button>
									</div>
								</form>
							) : null}
							{resolving === entry.id && !entry.resolvedAt ? (
								<form
									onSubmit={event => void submitIncident(event, entry.id)}
									className="space-y-3"
								>
									<div className="grid gap-3 sm:grid-cols-2">
										{entry.containedAt ? (
											<p>
												<span className="font-medium">Recorded containment</span>
												<br />
												{manila.format(new Date(entry.containedAt))}
											</p>
										) : (
											<TimeField name="containedAt" label="Contained at" />
										)}
										<TimeField name="resolvedAt" label="Resolved at" />
									</div>
									<TextField name="correctiveAction" label="Corrective action" maxLength={3000} />
									<TextField name="prevention" label="Recurrence prevention" maxLength={3000} />
									<div className="flex gap-2">
										<Button type="submit" disabled={busy}>
											Save resolution
										</Button>
										<Button type="button" variant="outline" onClick={() => setResolving(undefined)}>
											Cancel
										</Button>
									</div>
								</form>
							) : null}
						</article>
					)
				})}
				<div className="flex gap-2">
					{beforeId ? (
						<Button variant="outline" onClick={() => setBeforeId(undefined)}>
							Latest incidents
						</Button>
					) : null}
					{list.data?.nextCursor ? (
						<Button
							variant="outline"
							onClick={() => setBeforeId(list.data?.nextCursor ?? undefined)}
						>
							Older incidents
						</Button>
					) : null}
				</div>
			</section>
		</main>
	)
}
