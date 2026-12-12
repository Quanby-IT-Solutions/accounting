"use client"

import { useRef, useState, type FormEvent } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { materialChangeImpactLabels, type MaterialChangeImpact } from "@repo/contracts"

import { WorkspacePageSkeleton } from "@/core/components/loading/workspace-page-skeleton"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { Textarea } from "@/core/components/ui/textarea"
import { orpc } from "@/services/orpc/client"

const philippineDateTime = new Intl.DateTimeFormat("en-PH", {
	dateStyle: "medium",
	timeStyle: "short",
	timeZone: "Asia/Manila",
})

function isMaterialChangeImpact(value: FormDataEntryValue): value is MaterialChangeImpact {
	return typeof value === "string" && Object.hasOwn(materialChangeImpactLabels, value)
}

export function ReleaseLog({ userId }: { userId: string }) {
	const [beforeId, setBeforeId] = useState<string>()
	const [message, setMessage] = useState("")
	const [classification, setClassification] = useState<"" | "minor" | "material">("")
	const submitInProgress = useRef(false)
	const client = useQueryClient()
	const queryKey = ["release-log", userId] as const
	const list = useQuery({
		...orpc.releaseLog.list.queryOptions({ input: { beforeId } }),
		queryKey: [...queryKey, beforeId ?? "latest"],
		retry: false,
	})
	const create = useMutation(orpc.releaseLog.create.mutationOptions())

	async function recordRelease(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		if (submitInProgress.current) return

		const form = event.currentTarget
		const input = new FormData(form)
		const field = (name: string) => String(input.get(name) ?? "").trim()
		const deployment = new Date(`${field("deployedAt")}:00+08:00`)
		if (!classification || !Number.isFinite(deployment.getTime())) {
			setMessage("Choose a classification and enter a valid deployment date and time.")
			return
		}

		const details = {
			version: field("version"),
			buildCommit: field("buildCommit"),
			approver: field("approver"),
			deployedAt: deployment.toISOString(),
			notes: field("notes"),
		}
		const impacts = input.getAll("materialImpact").filter(isMaterialChangeImpact)
		const approvalDate = new Date(`${field("approvedAt")}:00+08:00`)
		if (classification === "material") {
			if (!impacts.length) {
				setMessage("Select the areas affected by the material change.")
				return
			}
			if (!Number.isFinite(approvalDate.getTime()) || approvalDate > deployment) {
				setMessage("Enter an approval date and time on or before deployment.")
				return
			}
		}

		submitInProgress.current = true
		setMessage("")
		try {
			const saved = await create.mutateAsync(
				classification === "material"
					? {
							...details,
							classification,
							materialReview: {
								impacts,
								approvalReference: field("approvalReference"),
								approvedAt: approvalDate.toISOString(),
								verificationReference: field("verificationReference"),
							},
						}
					: { ...details, classification }
			)
			form.reset()
			setClassification("")
			setBeforeId(undefined)
			setMessage(`Release record #${saved.id} saved.`)
			await client.invalidateQueries({ queryKey })
		} catch {
			// The mutation error is displayed below. Keep the fields for retry.
		} finally {
			submitInProgress.current = false
		}
	}

	return (
		<main className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 sm:p-6">
			<header className="space-y-1">
				<h1 className="text-2xl font-semibold tracking-tight">Release Log</h1>
				<p className="text-muted-foreground text-sm">
					Record the build, approval and scope of a completed deployment.
				</p>
			</header>
			<section aria-labelledby="record-release" className="rounded-xl border p-4 sm:p-5">
				<h2 id="record-release" className="mb-4 font-semibold">
					Record a deployment
				</h2>
				<form onSubmit={recordRelease} className="grid gap-4 sm:grid-cols-2">
					<div className="space-y-2">
						<Label htmlFor="release-version">Version</Label>
						<Input id="release-version" name="version" required maxLength={80} />
					</div>
					<div className="space-y-2">
						<Label htmlFor="release-build">Build or commit reference</Label>
						<Input id="release-build" name="buildCommit" required maxLength={128} />
					</div>
					<div className="space-y-2">
						<Label htmlFor="release-classification">Change classification</Label>
						<select
							id="release-classification"
							name="classification"
							required
							aria-describedby="release-classification-help"
							value={classification}
							onChange={event => {
								const value = event.currentTarget.value
								setClassification(value === "minor" || value === "material" ? value : "")
							}}
							className="border-input bg-background h-9 w-full rounded-md border px-2 text-sm"
						>
							<option value="" disabled>
								Choose a classification
							</option>
							<option value="minor">Minor</option>
							<option value="material">Material</option>
						</select>
						<p id="release-classification-help" className="text-muted-foreground text-xs">
							Choose Material for changes to architecture, core functions, interfaces, hosting,
							data, security, reliability or BIR access.
						</p>
					</div>
					<div className="space-y-2">
						<Label htmlFor="release-approver">Approver</Label>
						<Input id="release-approver" name="approver" required maxLength={160} />
					</div>
					<div className="space-y-2 sm:col-span-2">
						<Label htmlFor="release-date">Deployment date and time (Philippine time)</Label>
						<Input id="release-date" name="deployedAt" type="datetime-local" required />
					</div>
					{classification === "material" ? (
						<fieldset className="grid gap-4 rounded-md border p-4 sm:col-span-2 sm:grid-cols-2">
							<legend className="px-1 text-sm font-semibold">Material change review</legend>
							<div className="space-y-2 sm:col-span-2">
								<p className="text-sm font-medium">Affected areas</p>
								<div className="grid gap-2 sm:grid-cols-3">
									{Object.entries(materialChangeImpactLabels).map(([value, label]) => (
										<label key={value} className="flex items-center gap-2 text-sm">
											<input type="checkbox" name="materialImpact" value={value} />
											{label}
										</label>
									))}
								</div>
							</div>
							<div className="space-y-2">
								<Label htmlFor="release-approval-reference">Approval reference</Label>
								<Input
									id="release-approval-reference"
									name="approvalReference"
									maxLength={500}
									required
								/>
							</div>
							<div className="space-y-2">
								<Label htmlFor="release-approval-date">
									Approval date and time (Philippine time)
								</Label>
								<Input
									id="release-approval-date"
									name="approvedAt"
									type="datetime-local"
									required
								/>
							</div>
							<div className="space-y-2 sm:col-span-2">
								<Label htmlFor="release-verification-reference">
									Verification evidence reference
								</Label>
								<Input
									id="release-verification-reference"
									name="verificationReference"
									maxLength={500}
									required
								/>
							</div>
						</fieldset>
					) : null}
					<div className="space-y-2 sm:col-span-2">
						<Label htmlFor="release-notes">Change summary</Label>
						<Textarea id="release-notes" name="notes" required maxLength={2000} />
					</div>
					<div className="flex flex-wrap items-center gap-3 sm:col-span-2">
						<Button type="submit" disabled={!list.isSuccess || create.isPending}>
							{create.isPending ? "Recording…" : "Record deployment"}
						</Button>
						<p role="status" className="text-sm">
							{message}
						</p>
						{create.error ? (
							<p role="alert" className="text-destructive text-sm">
								{create.error.message}
							</p>
						) : null}
					</div>
				</form>
			</section>
			<section aria-labelledby="deployment-history" className="space-y-3">
				<h2 id="deployment-history" className="font-semibold">
					Deployment history
				</h2>
				{list.isPending ? (
					<WorkspacePageSkeleton pathname="/accounting/release-log" contentOnly />
				) : null}
				{list.isError ? (
					<div className="space-y-2">
						<p role="alert" className="text-destructive text-sm">
							{list.error.message}
						</p>
						<Button variant="outline" onClick={() => void list.refetch()}>
							Retry
						</Button>
					</div>
				) : null}
				{list.isSuccess && list.data.entries.length === 0 ? (
					<p className="text-muted-foreground text-sm">No deployments recorded.</p>
				) : null}
				{list.isSuccess ? (
					<ul className="space-y-3">
						{list.data.entries.map(entry => (
							<li key={entry.id} className="space-y-2 rounded-xl border p-4 text-sm">
								<div className="flex flex-wrap items-center justify-between gap-2">
									<h3 className="font-semibold break-all">Version {entry.version}</h3>
									<span className="bg-muted rounded-md px-2 py-1 capitalize">
										{entry.classification}
									</span>
								</div>
								<dl className="grid gap-2 sm:grid-cols-2">
									<div>
										<dt className="text-muted-foreground">Build reference</dt>
										<dd className="break-all">{entry.buildCommit || "Unrecorded"}</dd>
									</div>
									<div>
										<dt className="text-muted-foreground">Approver</dt>
										<dd className="break-words">{entry.approver}</dd>
									</div>
									<div>
										<dt className="text-muted-foreground">Deployed (Philippine time)</dt>
										<dd>{philippineDateTime.format(new Date(entry.deployedAt))}</dd>
									</div>
									<div>
										<dt className="text-muted-foreground">Recorded (Philippine time)</dt>
										<dd>{philippineDateTime.format(new Date(entry.createdAt))}</dd>
									</div>
									{entry.createdBy ? (
										<div className="sm:col-span-2">
											<dt className="text-muted-foreground">Recorder account ID</dt>
											<dd className="break-all">{entry.createdBy}</dd>
										</div>
									) : null}
									{entry.materialReview ? (
										<>
											<div className="sm:col-span-2">
												<dt className="text-muted-foreground">Affected areas</dt>
												<dd>
													{entry.materialReview.impacts
														.map(impact => materialChangeImpactLabels[impact])
														.join(", ")}
												</dd>
											</div>
											<div>
												<dt className="text-muted-foreground">Approved (Philippine time)</dt>
												<dd>
													{philippineDateTime.format(new Date(entry.materialReview.approvedAt))}
												</dd>
											</div>
											<div>
												<dt className="text-muted-foreground">Approval reference</dt>
												<dd className="break-words">{entry.materialReview.approvalReference}</dd>
											</div>
											<div className="sm:col-span-2">
												<dt className="text-muted-foreground">Verification evidence reference</dt>
												<dd className="break-words">
													{entry.materialReview.verificationReference}
												</dd>
											</div>
										</>
									) : null}
								</dl>
								{entry.classification === "material" && !entry.materialReview ? (
									<p className="text-muted-foreground">Structured review details unavailable.</p>
								) : null}
								{entry.notes ? (
									<p className="break-words whitespace-pre-wrap">{entry.notes}</p>
								) : null}
							</li>
						))}
					</ul>
				) : null}
				<div className="flex flex-wrap gap-2">
					{beforeId ? (
						<Button variant="outline" onClick={() => setBeforeId(undefined)}>
							Latest entries
						</Button>
					) : null}
					{list.isSuccess && list.data.nextCursor ? (
						<Button
							variant="outline"
							onClick={() => setBeforeId(list.data.nextCursor ?? undefined)}
						>
							Older entries
						</Button>
					) : null}
				</div>
			</section>
		</main>
	)
}
