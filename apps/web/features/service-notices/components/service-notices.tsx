"use client"

import { useRef, useState, type FormEvent } from "react"
import Link from "next/link"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { WorkspacePageSkeleton } from "@/core/components/loading/workspace-page-skeleton"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { Textarea } from "@/core/components/ui/textarea"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { useOptionalBranchWorkspaces } from "@/features/branch-workspaces/components/branch-workspaces-provider"

const labels = {
	outage: "Service disruption",
	suspension: "Service suspension",
	transition: "Service transition",
}
type Notice = {
	id: string
	kind: keyof typeof labels
	title: string
	body: string
	active: boolean
	createdAt: string
	acknowledgedAt: string | null
	receiptCount: number | null
}
type NoticePage = { entries: Notice[]; nextCursor: string | null; canPublish: boolean }
type NoticeAction =
	| { id: string; kind: "acknowledge" | "withdraw" }
	| { kind: "publish"; fields: { kind: string; title: string; body: string; requestId: string } }

const noticesPath = "/api/v1/service-notices"
const dateTime = new Intl.DateTimeFormat("en-PH", {
	dateStyle: "medium",
	timeStyle: "short",
	timeZone: "Asia/Manila",
})

async function requestNotices<T>(path: string, options: RequestInit = {}): Promise<T> {
	const response = await fetch(path, { cache: "no-store", ...options })
	const payload: unknown = await response.json().catch(() => null)
	if (!response.ok) throw new Error(getApiErrorMessage(payload, "Unable to load or update notices"))
	return payload as T
}

function sendNoticeAction(action: NoticeAction) {
	if (action.kind !== "publish") {
		return requestNotices(`${noticesPath}/${action.id}/${action.kind}`, { method: "POST" })
	}
	return requestNotices(noticesPath, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(action.fields),
	})
}

function CompanyNotices({ scopeKey }: { scopeKey: string }) {
	const [beforeId, setBeforeId] = useState<string>()
	const [message, setMessage] = useState("")
	const pendingPublication = useRef<{ signature: string; id: string }>(null)
	const client = useQueryClient()
	const queryKey = ["service-notices", scopeKey] as const
	const list = useQuery({
		queryKey: [...queryKey, beforeId ?? "latest"],
		queryFn: ({ signal }) =>
			requestNotices<NoticePage>(
				beforeId ? `${noticesPath}?beforeId=${encodeURIComponent(beforeId)}` : noticesPath,
				{ signal }
			),
		retry: false,
	})
	const update = useMutation({
		mutationFn: sendNoticeAction,
		onMutate: () => setMessage(""),
		onSuccess: (_result, action) => {
			if (action.kind === "publish") {
				setBeforeId(undefined)
				setMessage("Notice published in this workspace.")
			} else {
				setMessage(action.kind === "acknowledge" ? "Acknowledgment recorded." : "Notice withdrawn.")
			}
			return client.invalidateQueries({ queryKey })
		},
	})
	function publish(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		if (update.isPending) return
		const form = event.currentTarget
		const data = new FormData(form)
		const value = (key: string) => String(data.get(key) ?? "").trim()
		const fields = { kind: value("kind"), title: value("title"), body: value("body") }
		const signature = JSON.stringify(fields)
		if (pendingPublication.current?.signature !== signature)
			pendingPublication.current = { signature, id: crypto.randomUUID() }
		update.mutate(
			{ kind: "publish", fields: { ...fields, requestId: pendingPublication.current.id } },
			{
				onSuccess: () => {
					form.reset()
					pendingPublication.current = null
				},
			}
		)
	}

	if (list.isPending)
		return <WorkspacePageSkeleton pathname="/accounting/service-notices" contentOnly />
	if (list.isError)
		return (
			<div className="space-y-2">
				<p role="alert" className="text-destructive">
					{list.error.message}
				</p>
				<Button variant="outline" onClick={() => void list.refetch()}>
					Retry
				</Button>
			</div>
		)
	const { canPublish, entries, nextCursor } = list.data
	return (
		<>
			{message ? (
				<p role="status" className="text-sm">
					{message}
				</p>
			) : null}
			{update.error ? (
				<p role="alert" className="text-destructive text-sm">
					{update.error.message}
				</p>
			) : null}
			{canPublish ? (
				<section
					aria-labelledby="publish-notice"
					className="space-y-4 rounded-xl border p-4 sm:p-5"
				>
					<h2 id="publish-notice" className="font-semibold">
						Publish to this company workspace
					</h2>
					<form className="space-y-3" onSubmit={publish}>
						<div className="space-y-2">
							<Label htmlFor="notice-kind">Category</Label>
							<select
								id="notice-kind"
								name="kind"
								required
								defaultValue=""
								className="border-input bg-background h-9 w-full rounded-md border px-2 text-sm sm:max-w-xs"
							>
								<option value="" disabled>
									Choose a category
								</option>
								{Object.entries(labels).map(([kind, label]) => (
									<option key={kind} value={kind}>
										{label}
									</option>
								))}
							</select>
						</div>
						<div className="space-y-2">
							<Label htmlFor="notice-title">Title</Label>
							<Input id="notice-title" name="title" required maxLength={160} />
						</div>
						<div className="space-y-2">
							<Label htmlFor="notice-body">Message and next steps</Label>
							<Textarea id="notice-body" name="body" required maxLength={4000} rows={4} />
						</div>
						<Button type="submit" disabled={update.isPending}>
							Publish in app
						</Button>
					</form>
				</section>
			) : null}
			<section aria-labelledby="notices-history" className="space-y-3">
				<h2 id="notices-history" className="font-semibold">
					{canPublish ? "Notice history" : "Active notices"}
				</h2>
				{entries.length === 0 ? (
					<p className="text-muted-foreground text-sm">No service notices.</p>
				) : null}
				<ul className="space-y-3">
					{entries.map(notice => (
						<li key={notice.id} className="space-y-2 rounded-xl border p-4 text-sm">
							<div className="flex flex-wrap items-center gap-2">
								<h3 className="font-semibold">{notice.title}</h3>
								<span className="bg-muted rounded-md px-2 py-1 text-xs">{labels[notice.kind]}</span>
								{!notice.active ? (
									<span className="text-muted-foreground text-xs">Withdrawn</span>
								) : null}
							</div>
							<p className="text-muted-foreground">{dateTime.format(new Date(notice.createdAt))}</p>
							<p className="break-words whitespace-pre-wrap">{notice.body}</p>
							{notice.acknowledgedAt ? (
								<p className="text-muted-foreground">
									Acknowledged {dateTime.format(new Date(notice.acknowledgedAt))}
								</p>
							) : null}
							{notice.receiptCount !== null ? (
								<p className="text-muted-foreground">Acknowledgments {notice.receiptCount}</p>
							) : null}
							<div className="flex flex-wrap gap-2">
								{notice.active && !notice.acknowledgedAt ? (
									<Button
										type="button"
										variant="outline"
										size="sm"
										disabled={update.isPending}
										onClick={() => update.mutate({ kind: "acknowledge", id: notice.id })}
									>
										Acknowledge
									</Button>
								) : null}
								{canPublish && notice.active ? (
									<Button
										type="button"
										variant="outline"
										size="sm"
										disabled={update.isPending}
										onClick={() => update.mutate({ kind: "withdraw", id: notice.id })}
									>
										Withdraw
									</Button>
								) : null}
							</div>
						</li>
					))}
				</ul>
				<div className="flex gap-2">
					{beforeId ? (
						<Button variant="outline" onClick={() => setBeforeId(undefined)}>
							Latest notices
						</Button>
					) : null}
					{nextCursor ? (
						<Button variant="outline" onClick={() => setBeforeId(nextCursor)}>
							Older notices
						</Button>
					) : null}
				</div>
			</section>
		</>
	)
}

export function ServiceNotices() {
	const workspace = useOptionalBranchWorkspaces()
	return (
		<main className="mx-auto flex w-full max-w-5xl flex-col gap-5 p-4 sm:p-6">
			<header className="flex flex-wrap items-center justify-between gap-3">
				<h1 className="text-2xl font-semibold tracking-tight">Service Notices</h1>
				<Link
					href="/accounting/support-tickets"
					className="text-primary text-sm font-medium underline underline-offset-4"
				>
					Contact support
				</Link>
			</header>
			{workspace?.identity.companyId ? (
				<CompanyNotices key={workspace.scopeKey} scopeKey={workspace.scopeKey} />
			) : (
				<p className="text-muted-foreground text-sm">Select a company workspace to view notices.</p>
			)}
		</main>
	)
}
