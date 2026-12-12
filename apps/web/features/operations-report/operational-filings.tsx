"use client"

import { useLayoutEffect, useRef, useState, type FormEvent } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { orpc } from "@/services/orpc/client"
import type { V1Outputs } from "@/services/orpc/contract-types"

type Filing = V1Outputs["operationsReport"]["prepareFiling"]
type Operation = "prepare" | "download" | "publish" | "receipt"
const manila = new Intl.DateTimeFormat("en-PH", {
	dateStyle: "medium",
	timeStyle: "short",
	timeZone: "Asia/Manila",
})
const refPattern = "[A-Za-z0-9][A-Za-z0-9._\\-]{0,63}"
const channelPattern = "[\\p{L}\\p{N}][\\p{L}\\p{N} ._:\\/&\\(\\)\\-]*"
const receiptPattern = "[A-Za-z0-9][A-Za-z0-9 ._:\\/\\-]*"

function submittedInUtc(value: string, generatedAt: string) {
	const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(value)
	if (!match) throw new Error("Enter the submission date and time in Philippine time.")
	const local = `${match[1]}:${match[2] ?? "00"}.${(match[3] ?? "").padEnd(3, "0")}`
	const submittedAt = Date.parse(`${local}+08:00`)
	if (
		!Number.isFinite(submittedAt) ||
		new Date(submittedAt + 28_800_000).toISOString().slice(0, -1) !== local
	)
		throw new Error("Enter a valid submission date and time.")
	if (submittedAt < Date.parse(generatedAt) || submittedAt > Date.now())
		throw new Error("Choose a submission time between package preparation and now.")
	return new Date(submittedAt).toISOString()
}

export function OperationalFilings({
	companyId,
	userId,
	from,
	to,
	canPrepare,
}: {
	companyId: string
	userId: string
	from: string
	to: string
	canPrepare: boolean
}) {
	const [online, setOnline] = useState(false)
	const [pending, setPending] = useState<Operation>()
	const [feedback, setFeedback] = useState<{ message: string; error?: boolean }>()
	const active = useRef<AbortController | null>(null)
	const preparation = useRef<{ evidence: string; requestId: string } | undefined>(undefined)
	const queryClient = useQueryClient()
	const queryKey = ["operations-report-filings", userId, companyId, from, to] as const
	const validPeriod = Boolean(from && to && from <= to)
	const listing = useQuery({
		...orpc.operationsReport.filings.queryOptions({ input: { companyId, from, to } }),
		queryKey,
		enabled: online && validPeriod,
		meta: { storeOffline: false },
		retry: false,
		staleTime: 0,
		refetchOnMount: "always",
		refetchOnWindowFocus: "always",
	})
	const filings =
		online && listing.isFetchedAfterMount && !listing.isError && !listing.isFetching
			? listing.data?.filings.filter(filing => filing.from === from && filing.to === to)
			: undefined

	useLayoutEffect(() => {
		function updateConnection() {
			setOnline(navigator.onLine)
			if (!navigator.onLine) active.current?.abort()
		}
		updateConnection()
		window.addEventListener("online", updateConnection)
		window.addEventListener("offline", updateConnection)
		return () => {
			active.current?.abort()
			active.current = null
			window.removeEventListener("online", updateConnection)
			window.removeEventListener("offline", updateConnection)
		}
	}, [])

	async function run(
		kind: Operation,
		request: (signal: AbortSignal) => Promise<string>,
		fallback: string
	) {
		if (active.current || !navigator.onLine) return
		const controller = new AbortController()
		active.current = controller
		setPending(kind)
		setFeedback(undefined)
		try {
			const message = await request(controller.signal)
			if (!controller.signal.aborted) setFeedback({ message })
		} catch (error) {
			if (!controller.signal.aborted)
				setFeedback({ message: getApiErrorMessage(error, fallback), error: true })
		} finally {
			if (active.current === controller) {
				active.current = null
				setPending(undefined)
			}
		}
	}

	function observeSaved(filing: Filing) {
		if (filing.from !== from || filing.to !== to)
			throw new Error("The returned package belongs to a different reporting period.")
		queryClient.setQueryData<V1Outputs["operationsReport"]["filings"]>(queryKey, previous => ({
			filings: [filing, ...(previous?.filings ?? []).filter(row => row.id !== filing.id)],
		}))
		void queryClient.invalidateQueries({ queryKey, exact: true })
	}

	async function prepareFiling(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		if (!canPrepare || !filings) return
		const form = event.currentTarget
		const fields = new FormData(form)
		const evidence = String(fields.get("financialSustainabilityReference") ?? "").trim()
		await run(
			"prepare",
			async signal => {
				const previous = preparation.current
				const requestId = previous?.evidence === evidence ? previous.requestId : crypto.randomUUID()
				preparation.current = { evidence, requestId }
				const filing = await orpc.operationsReport.prepareFiling.call(
					{
						companyId,
						from,
						to,
						requestId,
						...(evidence ? { financialSustainabilityReference: evidence } : {}),
					},
					{ signal }
				)
				signal.throwIfAborted()
				observeSaved(filing)
				preparation.current = undefined
				form.reset()
				return "Filing package saved."
			},
			"The filing package could not be prepared. Try again."
		)
	}

	async function downloadFiling(filing: Filing) {
		await run(
			"download",
			async signal => {
				const file = await orpc.operationsReport.filingPackage.call(
					{ companyId, id: filing.id },
					{ signal }
				)
				signal.throwIfAborted()
				const bytes = new TextEncoder().encode(file.payload)
				const digest = await crypto.subtle.digest("SHA-256", bytes)
				const sha256 = Array.from(new Uint8Array(digest), value =>
					value.toString(16).padStart(2, "0")
				).join("")
				if (file.sha256 !== filing.sha256 || sha256 !== filing.sha256)
					throw new Error(
						"The package failed the checksum verification. Refresh the list and try again."
					)
				if (!/^[A-Za-z0-9_.-]+\.json$/.test(file.filename))
					throw new Error("The server returned an invalid package filename.")
				signal.throwIfAborted()
				const url = URL.createObjectURL(new Blob([bytes], { type: "application/json" }))
				const link = document.createElement("a")
				link.href = url
				link.download = file.filename
				link.click()
				window.setTimeout(() => URL.revokeObjectURL(url), 1000)
				return "Verified package downloaded."
			},
			"The package could not be downloaded. Try again."
		)
	}

	async function recordReceipt(event: FormEvent<HTMLFormElement>, filing: Filing) {
		event.preventDefault()
		const fields = new FormData(event.currentTarget)
		const field = (key: string) => String(fields.get(key) ?? "").trim()
		await run(
			"receipt",
			async signal => {
				const saved = await orpc.operationsReport.recordFilingReceipt.call(
					{
						companyId,
						id: filing.id,
						channel: field("channel"),
						receiptReference: field("receiptReference"),
						evidenceReference: field("evidenceReference"),
						submittedAt: submittedInUtc(field("submittedAt"), filing.generatedAt),
					},
					{ signal }
				)
				signal.throwIfAborted()
				if (saved.id !== filing.id || saved.sha256 !== filing.sha256 || !saved.receipt)
					throw new Error("Refresh the package list to verify the recorded receipt.")
				observeSaved(saved)
				return "External receipt recorded."
			},
			"The external receipt could not be recorded. Try again."
		)
	}

	async function publishFiling(filing: Filing) {
		if (!filings?.some(saved => saved.id === filing.id && saved.sha256 === filing.sha256)) return
		await run(
			"publish",
			async signal => {
				const saved = await orpc.operationsReport.publishFiling.call(
					{ companyId, id: filing.id, sha256: filing.sha256 },
					{ signal }
				)
				signal.throwIfAborted()
				if (saved.id !== filing.id || saved.sha256 !== filing.sha256 || !saved.delivery)
					throw new Error("Refresh the package list to verify sharing.")
				observeSaved(saved)
				return "Package shared with BIR Monitoring."
			},
			"The package could not be shared. Try again."
		)
	}

	return (
		<section
			aria-labelledby="operational-filings"
			className="space-y-4 rounded-xl border p-4 sm:p-5"
		>
			<header className="flex flex-wrap items-start justify-between gap-3">
				<div className="flex-1 basis-56 space-y-1">
					<h2 id="operational-filings" className="font-semibold">
						Operational report filings
					</h2>
					<p className="text-muted-foreground text-sm">
						Prepare a package for the selected period. Share it for officer review and record any
						external receipt from the BIR-designated filing channel against the same version.
					</p>
				</div>
				<Button
					type="button"
					size="sm"
					variant="outline"
					disabled={!online || !validPeriod || listing.isFetching || Boolean(pending)}
					onClick={() => void listing.refetch()}
				>
					Refresh filing status
				</Button>
			</header>
			<form onSubmit={prepareFiling} className="flex flex-wrap items-end gap-3">
				<label className="min-w-0 flex-1 basis-56 space-y-2 text-sm font-medium">
					<span>Financial sustainability evidence reference (optional)</span>
					<Input
						name="financialSustainabilityReference"
						maxLength={64}
						pattern={refPattern}
						disabled={Boolean(pending)}
					/>
				</label>
				<Button type="submit" disabled={!canPrepare || !filings || Boolean(pending)}>
					{pending === "prepare" ? "Preparing…" : "Prepare filing package"}
				</Button>
			</form>
			{feedback ? (
				<p
					role={feedback.error ? "alert" : "status"}
					className={feedback.error ? "text-destructive text-sm" : "text-sm"}
				>
					{feedback.message}
				</p>
			) : null}
			{!online ? (
				<p className="text-muted-foreground text-sm">Connect to view and manage filings.</p>
			) : null}
			{online && validPeriod && (listing.isPending || listing.isFetching) ? (
				<p role="status" className="text-muted-foreground text-sm">
					Loading saved packages…
				</p>
			) : null}
			{online && listing.isError ? (
				<div className="flex flex-wrap items-center gap-2">
					<p role="alert" className="text-destructive text-sm">
						{getApiErrorMessage(listing.error, "Saved packages could not be loaded.")}
					</p>
					<Button type="button" size="sm" variant="outline" onClick={() => void listing.refetch()}>
						Retry
					</Button>
				</div>
			) : null}
			{filings?.length === 0 ? (
				<p className="text-muted-foreground text-sm">
					No filing packages for {from} to {to}.
				</p>
			) : null}
			{filings?.length ? (
				<ul className="divide-y rounded-lg border">
					{filings.map(filing => (
						<li key={filing.id} className="space-y-3 p-3 sm:p-4">
							<div className="flex flex-wrap items-start justify-between gap-2">
								<div className="min-w-0 space-y-1">
									<p className="text-sm font-medium">Package {filing.id}</p>
									<p className="text-muted-foreground text-sm">
										Prepared {manila.format(new Date(filing.generatedAt))}
									</p>
								</div>
								<Button
									type="button"
									size="sm"
									variant="outline"
									disabled={Boolean(pending)}
									onClick={() => void downloadFiling(filing)}
								>
									Download package JSON
								</Button>
							</div>
							<p className="text-muted-foreground text-xs">
								SHA-256 <code className="break-all">{filing.sha256}</code>
							</p>
							{filing.delivery ? (
								<div className="space-y-1 text-sm">
									<p className="font-medium">Shared with BIR Monitoring</p>
									<p className="text-muted-foreground">
										Shared {manila.format(new Date(filing.delivery.publishedAt))}
									</p>
									<p className="text-muted-foreground">
										{filing.delivery.firstAcknowledgedAt
											? `Portal receipt acknowledged ${manila.format(new Date(filing.delivery.firstAcknowledgedAt))}`
											: "Awaiting portal acknowledgment"}
									</p>
								</div>
							) : (
								<details>
									<summary className="cursor-pointer text-sm font-medium">
										Share with BIR Monitoring
									</summary>
									<p className="text-muted-foreground mt-2 text-sm">
										Authorized officers for this workspace will be able to download this saved
										package and acknowledge receipt in the portal. Record official filing receipts
										separately.
									</p>
									<Button
										type="button"
										size="sm"
										className="mt-2"
										disabled={Boolean(pending)}
										aria-label={`Confirm sharing package ${filing.id}`}
										onClick={() => void publishFiling(filing)}
									>
										{pending === "publish" ? "Sharing…" : "Confirm sharing"}
									</Button>
								</details>
							)}
							{filing.receipt ? (
								<div className="space-y-1 text-sm">
									<p className="font-medium">Receipt recorded (external filing)</p>
									<p className="break-words">
										{filing.receipt.channel} · {filing.receipt.receiptReference}
									</p>
									<p className="text-muted-foreground">
										Submitted {manila.format(new Date(filing.receipt.submittedAt))} · Evidence{" "}
										{filing.receipt.evidenceReference}
									</p>
								</div>
							) : (
								<details>
									<summary className="cursor-pointer text-sm font-medium">
										Record external receipt
									</summary>
									<form
										onSubmit={event => void recordReceipt(event, filing)}
										className="mt-3 space-y-3"
									>
										<fieldset disabled={Boolean(pending)} className="grid gap-3 sm:grid-cols-2">
											<label className="space-y-2 text-sm">
												<span>Submission channel</span>
												<Input name="channel" maxLength={80} pattern={channelPattern} required />
											</label>
											<label className="space-y-2 text-sm">
												<span>External receipt reference</span>
												<Input
													name="receiptReference"
													maxLength={128}
													pattern={receiptPattern}
													required
												/>
											</label>
											<label className="space-y-2 text-sm">
												<span>Supporting evidence reference</span>
												<Input
													name="evidenceReference"
													maxLength={64}
													pattern={refPattern}
													required
												/>
											</label>
											<label className="space-y-2 text-sm">
												<span>Submitted at (Philippine time)</span>
												<Input name="submittedAt" type="datetime-local" step="0.001" required />
											</label>
										</fieldset>
										<Button type="submit" size="sm" disabled={Boolean(pending)}>
											{pending === "receipt" ? "Saving…" : "Save receipt"}
										</Button>
									</form>
								</details>
							)}
						</li>
					))}
				</ul>
			) : null}
		</section>
	)
}
