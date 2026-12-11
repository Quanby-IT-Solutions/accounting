"use client"

import { useState, type FormEvent } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { WorkspacePageSkeleton } from "@/core/components/loading/workspace-page-skeleton"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { Textarea } from "@/core/components/ui/textarea"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { useOptionalBranchWorkspaces } from "@/features/branch-workspaces/components/branch-workspaces-provider"

type Contacts = { channels: string; hours: string; escalation: string }
type SupportPage = {
	tickets: {
		id: string
		subject: string
		body: string
		status: string
		createdAt: string
		firstResponseAt: string | null
		openedByCurrentUser: boolean
	}[]
	nextCursor: string | null
	contacts: Contacts
	canSubmit: boolean
	canResolve: boolean
	canEditContacts: boolean
}
type SupportAction =
	| { kind: "submit"; subject: string; body: string }
	| { kind: "resolve"; id: string }
	| { kind: "acknowledge"; id: string }
	| { kind: "contacts"; contacts: Contacts }

const supportPath = "/api/v1/support-tickets"
const dateTime = new Intl.DateTimeFormat("en-PH", {
	dateStyle: "medium",
	timeStyle: "short",
	timeZone: "Asia/Manila",
})

async function requestSupport<T>(path: string, options: RequestInit = {}): Promise<T> {
	const response = await fetch(path, { cache: "no-store", ...options })
	const payload: unknown = await response.json().catch(() => null)
	if (!response.ok) throw new Error(getApiErrorMessage(payload, "Unable to load or update support"))
	return payload as T
}

function applyAction(action: SupportAction) {
	if (action.kind === "resolve" || action.kind === "acknowledge") {
		return requestSupport<{ id: string }>(`${supportPath}/${action.id}/${action.kind}`, {
			method: "PATCH",
		})
	}
	const settings = action.kind === "contacts"
	return requestSupport<{ id?: string }>(`${supportPath}${settings ? "/contacts" : ""}`, {
		method: settings ? "PUT" : "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(
			settings ? action.contacts : { subject: action.subject, body: action.body }
		),
	})
}

function SupportWorkspace({ scopeKey }: { scopeKey: string }) {
	const [beforeId, setBeforeId] = useState<string>()
	const [message, setMessage] = useState("")
	const client = useQueryClient()
	const queryKey = ["support-tickets", scopeKey] as const
	const list = useQuery({
		queryKey: [...queryKey, beforeId ?? "latest"],
		queryFn: ({ signal }) =>
			requestSupport<SupportPage>(
				beforeId ? `${supportPath}?beforeId=${encodeURIComponent(beforeId)}` : supportPath,
				{ signal }
			),
		retry: false,
	})
	const update = useMutation({
		mutationFn: applyAction,
		onMutate: () => setMessage(""),
		onSuccess: (result, action) => {
			if (action.kind === "submit") {
				setBeforeId(undefined)
				setMessage(`Support ticket #${result.id} is open.`)
			} else if (action.kind === "resolve") {
				setMessage(`Support ticket #${action.id} was resolved.`)
			} else if (action.kind === "acknowledge") {
				setMessage(`Support ticket #${action.id} was acknowledged.`)
			} else {
				setMessage("Support contacts saved.")
			}
			return client.invalidateQueries({ queryKey })
		},
	})

	function submitTicket(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		if (update.isPending) return
		const form = event.currentTarget
		const fields = new FormData(form)
		update.mutate(
			{ kind: "submit", subject: String(fields.get("subject")), body: String(fields.get("body")) },
			{ onSuccess: () => form.reset() }
		)
	}

	function saveContacts(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		if (update.isPending) return
		const fields = new FormData(event.currentTarget)
		update.mutate({
			kind: "contacts",
			contacts: {
				channels: String(fields.get("channels")),
				hours: String(fields.get("hours")),
				escalation: String(fields.get("escalation")),
			},
		})
	}

	if (list.isPending)
		return <WorkspacePageSkeleton pathname="/accounting/support-tickets" contentOnly />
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

	const { contacts, tickets, canSubmit, canResolve, canEditContacts, nextCursor } = list.data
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
			<div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
				{canSubmit ? (
					<section
						aria-labelledby="open-support-ticket"
						className="space-y-4 rounded-xl border p-4 sm:p-5"
					>
						<h2 id="open-support-ticket" className="font-semibold">
							Open a ticket
						</h2>
						<form onSubmit={submitTicket} className="space-y-3">
							<div className="space-y-2">
								<Label htmlFor="support-subject">Subject</Label>
								<Input id="support-subject" name="subject" required maxLength={160} />
							</div>
							<div className="space-y-2">
								<Label htmlFor="support-description">Description</Label>
								<Textarea id="support-description" name="body" rows={4} required maxLength={4000} />
							</div>
							<Button type="submit" disabled={update.isPending}>
								Open ticket
							</Button>
						</form>
					</section>
				) : null}
				<section
					aria-labelledby="support-contacts"
					className="space-y-4 rounded-xl border p-4 sm:p-5"
				>
					<h2 id="support-contacts" className="font-semibold">
						Support contacts
					</h2>
					{canEditContacts ? (
						<form onSubmit={saveContacts} key={JSON.stringify(contacts)} className="space-y-3">
							<div className="space-y-2">
								<Label htmlFor="support-channels">Contact channels</Label>
								<Textarea
									id="support-channels"
									name="channels"
									defaultValue={contacts.channels}
									maxLength={500}
								/>
							</div>
							<div className="space-y-2">
								<Label htmlFor="support-hours">Support hours</Label>
								<Input
									id="support-hours"
									name="hours"
									defaultValue={contacts.hours}
									maxLength={300}
								/>
							</div>
							<div className="space-y-2">
								<Label htmlFor="support-escalation">Escalation</Label>
								<Textarea
									id="support-escalation"
									name="escalation"
									defaultValue={contacts.escalation}
									maxLength={500}
								/>
							</div>
							<Button type="submit" variant="outline" disabled={update.isPending}>
								Save contacts
							</Button>
						</form>
					) : contacts.channels || contacts.hours || contacts.escalation ? (
						<dl className="space-y-3 text-sm">
							{[
								["Contact channels", contacts.channels],
								["Support hours", contacts.hours],
								["Escalation", contacts.escalation],
							]
								.filter(([, value]) => value)
								.map(([label, value]) => (
									<div key={label}>
										<dt className="text-muted-foreground">{label}</dt>
										<dd className="whitespace-pre-wrap break-words">{value}</dd>
									</div>
								))}
						</dl>
					) : (
						<p className="text-muted-foreground text-sm">Support contact details are pending.</p>
					)}
				</section>
			</div>
			<section aria-labelledby="support-ticket-history" className="space-y-3">
				<h2 id="support-ticket-history" className="font-semibold">
					{canResolve ? "Company tickets" : "Your tickets"}
				</h2>
				{tickets.length === 0 ? (
					<p className="text-muted-foreground text-sm">No support tickets.</p>
				) : null}
				<ul className="space-y-3">
					{tickets.map(ticket => (
						<li key={ticket.id} className="space-y-2 rounded-xl border p-4">
							<div className="flex flex-wrap items-center gap-2">
								<h3 className="font-medium">
									#{ticket.id} {ticket.subject}
								</h3>
								<span className="bg-muted rounded-md px-2 py-1 text-xs capitalize">
									{ticket.status}
								</span>
							</div>
							<p className="text-muted-foreground text-xs">
								{dateTime.format(new Date(ticket.createdAt))}
							</p>
							{ticket.firstResponseAt ? (
								<p className="text-muted-foreground text-xs">
									Acknowledged {dateTime.format(new Date(ticket.firstResponseAt))}
								</p>
							) : null}
							<p className="whitespace-pre-wrap break-words text-sm">{ticket.body}</p>
							{canResolve && ticket.status === "open" ? (
								<div className="flex flex-wrap gap-2">
									{!ticket.firstResponseAt && !ticket.openedByCurrentUser ? (
										<Button
											variant="outline"
											size="sm"
											disabled={update.isPending}
											onClick={() => update.mutate({ kind: "acknowledge", id: ticket.id })}
										>
											Acknowledge ticket
										</Button>
									) : null}
									<Button
										variant="outline"
										size="sm"
										disabled={update.isPending}
										onClick={() => update.mutate({ kind: "resolve", id: ticket.id })}
									>
										Resolve ticket
									</Button>
								</div>
							) : null}
						</li>
					))}
				</ul>
				<div className="flex gap-2">
					{beforeId ? (
						<Button variant="outline" onClick={() => setBeforeId(undefined)}>
							Latest tickets
						</Button>
					) : null}
					{nextCursor ? (
						<Button variant="outline" onClick={() => setBeforeId(nextCursor)}>
							Older tickets
						</Button>
					) : null}
				</div>
			</section>
		</>
	)
}

export function SupportTickets() {
	const workspace = useOptionalBranchWorkspaces()
	return (
		<main className="mx-auto flex w-full max-w-5xl flex-col gap-5 p-4 sm:p-6">
			<header className="space-y-1">
				<h1 className="text-2xl font-semibold tracking-tight">Support</h1>
				<p className="text-muted-foreground text-sm">
					Request help with invoice access, transmission, retrieval, or migration.
				</p>
			</header>
			{workspace?.identity.companyId ? (
				<SupportWorkspace key={workspace.scopeKey} scopeKey={workspace.scopeKey} />
			) : (
				<p className="text-muted-foreground text-sm">Select a company workspace to open support.</p>
			)}
		</main>
	)
}
