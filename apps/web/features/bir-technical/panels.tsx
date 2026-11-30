"use client"

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { Textarea } from "@/core/components/ui/textarea"
import { orpc } from "@/services/orpc/client"

function message(error: unknown) {
	return error instanceof Error ? error.message : "The request could not be completed."
}

function download(file: { filename: string; contentBase64: string; mediaType: string }) {
	const bytes = Uint8Array.from(atob(file.contentBase64), char => char.charCodeAt(0))
	const url = URL.createObjectURL(new Blob([bytes], { type: file.mediaType }))
	const anchor = document.createElement("a")
	anchor.href = url
	anchor.download = file.filename
	anchor.click()
	URL.revokeObjectURL(url)
}

function Panel({
	title,
	description,
	children,
}: {
	title: string
	description: string
	children: React.ReactNode
}) {
	return (
		<main className="mx-auto max-w-3xl space-y-6 p-6">
			<header className="space-y-1">
				<h1 className="text-2xl font-semibold">{title}</h1>
				<p className="text-muted-foreground text-sm">{description}</p>
			</header>
			{children}
		</main>
	)
}

export function AppVersionFooter() {
	const query = useQuery(orpc.birTechnical.version.queryOptions())
	const version = query.data?.version ?? "…"
	const commit = query.data?.buildCommit ?? "…"
	return (
		<footer className="text-muted-foreground border-t px-6 py-3 text-xs">
			Version {version} · build {commit}
		</footer>
	)
}

export function PlatformNoticeBanner() {
	const query = useQuery(orpc.birTechnical.notices.queryOptions())
	const notices = query.data ?? []
	if (!notices.length) return null
	return (
		<div className="bg-muted border-b px-6 py-3 text-sm">
			{notices.map(notice => (
				<p key={notice.id}>
					<strong className="capitalize">{notice.kind}.</strong> {notice.title} — {notice.body}
				</p>
			))}
		</div>
	)
}

export function ReleaseLogScreen() {
	const query = useQuery(orpc.birTechnical.listReleases.queryOptions())
	const [version, setVersion] = useState("")
	const [classification, setClassification] = useState<"minor" | "material">("minor")
	const [approver, setApprover] = useState("")
	const [deployedAt, setDeployedAt] = useState("")
	const [notes, setNotes] = useState("")
	const create = useMutation(orpc.birTechnical.createRelease.mutationOptions())
	return (
		<Panel
			title="Release log"
			description="Platform administrators record each deployment as minor or material."
		>
			<form
				className="grid gap-3"
				onSubmit={event => {
					event.preventDefault()
					create.mutate(
						{ version, classification, approver, deployedAt, notes },
						{ onSuccess: () => query.refetch() }
					)
				}}
			>
				<Label htmlFor="release-version">Version</Label>
				<Input
					id="release-version"
					value={version}
					onChange={event => setVersion(event.target.value)}
				/>
				<Label htmlFor="release-class">Classification</Label>
				<select
					id="release-class"
					className="border-input bg-background h-9 rounded-md border px-2"
					value={classification}
					onChange={event => setClassification(event.target.value as "minor" | "material")}
				>
					<option value="minor">Minor</option>
					<option value="material">Material</option>
				</select>
				<Label htmlFor="release-approver">Approver</Label>
				<Input
					id="release-approver"
					value={approver}
					onChange={event => setApprover(event.target.value)}
				/>
				<Label htmlFor="release-date">Deployment date</Label>
				<Input
					id="release-date"
					type="datetime-local"
					value={deployedAt}
					onChange={event => setDeployedAt(event.target.value)}
				/>
				<Label htmlFor="release-notes">Notes</Label>
				<Textarea
					id="release-notes"
					value={notes}
					onChange={event => setNotes(event.target.value)}
				/>
				<Button type="submit">Record release</Button>
				{create.error ? <p className="text-destructive text-sm">{message(create.error)}</p> : null}
			</form>
			<ul className="space-y-3">
				{(query.data ?? []).map(release => (
					<li key={release.id} className="rounded-md border p-3 text-sm">
						<strong>{release.version}</strong> · {release.classification} · {release.approver}
						<p className="text-muted-foreground">
							{release.deployedAt}
							{release.buildCommit ? ` · ${release.buildCommit}` : ""}
						</p>
						{release.notes ? <p>{release.notes}</p> : null}
					</li>
				))}
			</ul>
			{query.error ? <p className="text-destructive text-sm">{message(query.error)}</p> : null}
		</Panel>
	)
}

export function OwnBillingScreen({ companyId }: { companyId: string }) {
	const query = useQuery(
		orpc.birTechnical.ownBillingReport.queryOptions({
			input: { companyId },
			enabled: Boolean(companyId),
		})
	)
	const report = query.data
	return (
		<Panel
			title="Own billing"
			description="Quanby Solutions Inc. subscription and service invoices stay in this workspace and are reported apart from client sales."
		>
			<p className="text-sm">
				Own billing: {report?.ownCount ?? 0}. Client sales: {report?.clientCount ?? 0}.
			</p>
			<ul className="space-y-2 text-sm">
				{(report?.invoices ?? []).map(invoice => (
					<li key={invoice.id} className="rounded-md border p-3">
						{invoice.invoiceNo ?? invoice.id} · {invoice.ownBilling ? "Own billing" : "Client sale"}{" "}
						· {invoice.netAmount}
					</li>
				))}
			</ul>
			{query.error ? <p className="text-destructive text-sm">{message(query.error)}</p> : null}
		</Panel>
	)
}

export function DebitMemoScreen() {
	return (
		<Panel
			title="Debit memo"
			description="Price and amount increases are not issued as debit memos."
		>
			<p className="bg-muted rounded-md border p-4 text-sm">
				Debit memos cannot increase a price or amount. Issue a new Sales Invoice that references the
				original invoice.
			</p>
		</Panel>
	)
}

export function TransitionExportScreen({ companyId }: { companyId: string }) {
	const [error, setError] = useState("")
	const [hash, setHash] = useState("")
	const queryClient = useQueryClient()
	return (
		<Panel
			title="Transition export"
			description="Workspace administrators download this taxpayer's invoices, lines, audit trail, and EIS submissions."
		>
			<Button
				type="button"
				onClick={() =>
					queryClient
						.fetchQuery(orpc.birTechnical.transitionExport.queryOptions({ input: { companyId } }))
						.then(file => {
							setHash(file.sha256)
							download(file)
						})
						.catch(cause => setError(message(cause)))
				}
			>
				Download ZIP
			</Button>
			{hash ? <p className="text-muted-foreground text-xs">SHA-256 {hash}</p> : null}
			{error ? <p className="text-destructive text-sm">{error}</p> : null}
		</Panel>
	)
}

export function RecoveryObjectives({ companyId }: { companyId: string }) {
	const query = useQuery(
		orpc.birTechnical.recovery.queryOptions({ input: { companyId }, enabled: Boolean(companyId) })
	)
	const [rto, setRto] = useState("")
	const [rpo, setRpo] = useState("")
	const save = useMutation(orpc.birTechnical.saveRecovery.mutationOptions())
	const shownRto = rto || query.data?.rto || ""
	const shownRpo = rpo || query.data?.rpo || ""
	return (
		<section className="mx-auto mb-6 max-w-3xl space-y-3 p-6">
			<h2 className="text-lg font-semibold">Recovery objectives</h2>
			<p className="text-muted-foreground text-sm">
				Saved recovery time objective (RTO) and recovery point objective (RPO) for this workspace.
			</p>
			<form
				className="grid gap-3 sm:grid-cols-2"
				onSubmit={event => {
					event.preventDefault()
					save.mutate(
						{ companyId, rto: shownRto, rpo: shownRpo },
						{ onSuccess: () => query.refetch() }
					)
				}}
			>
				<div>
					<Label htmlFor="rto">RTO</Label>
					<Input id="rto" value={shownRto} onChange={event => setRto(event.target.value)} />
				</div>
				<div>
					<Label htmlFor="rpo">RPO</Label>
					<Input id="rpo" value={shownRpo} onChange={event => setRpo(event.target.value)} />
				</div>
				<Button type="submit">Save objectives</Button>
			</form>
			{save.error ? <p className="text-destructive text-sm">{message(save.error)}</p> : null}
		</section>
	)
}

export function IncidentReportScreen({ companyId }: { companyId: string }) {
	const query = useQuery(
		orpc.birTechnical.incidents.queryOptions({ input: { companyId }, enabled: Boolean(companyId) })
	)
	const create = useMutation(orpc.birTechnical.createIncident.mutationOptions())
	const queryClient = useQueryClient()
	const [form, setForm] = useState({
		nature: "",
		affectedSystems: "",
		startedAt: "",
		endedAt: "",
		correctiveAction: "",
		prevention: "",
	})
	return (
		<Panel
			title="Incident reports"
			description="Report each incident to the BIR within 24 hours of the start time."
		>
			<p className="bg-muted rounded-md border p-3 text-sm">
				BIR reporting deadline: 24 hours from the incident start.
			</p>
			<form
				className="grid gap-3"
				onSubmit={event => {
					event.preventDefault()
					create.mutate(
						{ companyId, ...form, endedAt: form.endedAt || undefined },
						{ onSuccess: () => query.refetch() }
					)
				}}
			>
				<Label htmlFor="incident-nature">Nature</Label>
				<Input
					id="incident-nature"
					value={form.nature}
					onChange={event => setForm({ ...form, nature: event.target.value })}
				/>
				<Label htmlFor="incident-systems">Affected systems</Label>
				<Input
					id="incident-systems"
					value={form.affectedSystems}
					onChange={event => setForm({ ...form, affectedSystems: event.target.value })}
				/>
				<Label htmlFor="incident-start">Start</Label>
				<Input
					id="incident-start"
					type="datetime-local"
					value={form.startedAt}
					onChange={event => setForm({ ...form, startedAt: event.target.value })}
				/>
				<Label htmlFor="incident-end">End</Label>
				<Input
					id="incident-end"
					type="datetime-local"
					value={form.endedAt}
					onChange={event => setForm({ ...form, endedAt: event.target.value })}
				/>
				<Label htmlFor="incident-action">Corrective action</Label>
				<Textarea
					id="incident-action"
					value={form.correctiveAction}
					onChange={event => setForm({ ...form, correctiveAction: event.target.value })}
				/>
				<Label htmlFor="incident-prevention">Prevention</Label>
				<Textarea
					id="incident-prevention"
					value={form.prevention}
					onChange={event => setForm({ ...form, prevention: event.target.value })}
				/>
				<Button type="submit">Save incident</Button>
			</form>
			<div className="flex gap-2">
				<Button
					type="button"
					variant="outline"
					onClick={() =>
						queryClient
							.fetchQuery(orpc.birTechnical.incidentCsv.queryOptions({ input: { companyId } }))
							.then(download)
					}
				>
					Export CSV
				</Button>
				<Button
					type="button"
					variant="outline"
					onClick={() =>
						queryClient
							.fetchQuery(orpc.birTechnical.incidentPdf.queryOptions({ input: { companyId } }))
							.then(download)
					}
				>
					Export PDF
				</Button>
			</div>
			<ul className="space-y-3 text-sm">
				{(query.data ?? []).map(incident => (
					<li key={incident.id} className="rounded-md border p-3">
						<strong>{incident.nature}</strong>
						<p>Affected: {incident.affectedSystems}</p>
						<p>Start: {incident.startedAt}</p>
						<p>BIR reporting deadline: {incident.reportingDeadline}</p>
						<p>Corrective action: {incident.correctiveAction}</p>
						<p>Prevention: {incident.prevention}</p>
					</li>
				))}
			</ul>
		</Panel>
	)
}

export function PlatformNoticeScreen() {
	const query = useQuery(orpc.birTechnical.notices.queryOptions())
	const create = useMutation(orpc.birTechnical.createNotice.mutationOptions())
	const [kind, setKind] = useState<"outage" | "suspension" | "transition">("outage")
	const [title, setTitle] = useState("")
	const [body, setBody] = useState("")
	return (
		<Panel
			title="Platform notices"
			description="Broadcast an outage, suspension, or transition notice to every client workspace."
		>
			<form
				className="grid gap-3"
				onSubmit={event => {
					event.preventDefault()
					create.mutate({ kind, title, body }, { onSuccess: () => query.refetch() })
				}}
			>
				<Label htmlFor="notice-kind">Kind</Label>
				<select
					id="notice-kind"
					className="border-input bg-background h-9 rounded-md border px-2"
					value={kind}
					onChange={event => setKind(event.target.value as "outage" | "suspension" | "transition")}
				>
					<option value="outage">Outage</option>
					<option value="suspension">Suspension</option>
					<option value="transition">Transition</option>
				</select>
				<Label htmlFor="notice-title">Title</Label>
				<Input id="notice-title" value={title} onChange={event => setTitle(event.target.value)} />
				<Label htmlFor="notice-body">Message</Label>
				<Textarea id="notice-body" value={body} onChange={event => setBody(event.target.value)} />
				<Button type="submit">Broadcast</Button>
				{create.error ? <p className="text-destructive text-sm">{message(create.error)}</p> : null}
			</form>
			<ul className="space-y-2 text-sm">
				{(query.data ?? []).map(notice => (
					<li key={notice.id} className="rounded-md border p-3">
						<strong className="capitalize">{notice.kind}.</strong> {notice.title}
						<p>{notice.body}</p>
					</li>
				))}
			</ul>
		</Panel>
	)
}

export function SupportSettingsScreen() {
	const query = useQuery(orpc.birTechnical.supportSettings.queryOptions())
	const save = useMutation(orpc.birTechnical.saveSupportSettings.mutationOptions())
	const [channels, setChannels] = useState("")
	const [hours, setHours] = useState("")
	const [escalation, setEscalation] = useState("")
	return (
		<Panel
			title="Support settings"
			description="Platform administrators edit the channels shown on Help."
		>
			<form
				className="grid gap-3"
				onSubmit={event => {
					event.preventDefault()
					save.mutate(
						{
							channels: channels || query.data?.channels || "",
							hours: hours || query.data?.hours || "",
							escalation: escalation || query.data?.escalation || "",
						},
						{ onSuccess: () => query.refetch() }
					)
				}}
			>
				<Label htmlFor="support-channels">Channels</Label>
				<Textarea
					id="support-channels"
					value={channels || query.data?.channels || ""}
					onChange={event => setChannels(event.target.value)}
				/>
				<Label htmlFor="support-hours">Hours</Label>
				<Textarea
					id="support-hours"
					value={hours || query.data?.hours || ""}
					onChange={event => setHours(event.target.value)}
				/>
				<Label htmlFor="support-escalation">Escalation</Label>
				<Textarea
					id="support-escalation"
					value={escalation || query.data?.escalation || ""}
					onChange={event => setEscalation(event.target.value)}
				/>
				<Button type="submit">Save support settings</Button>
			</form>
		</Panel>
	)
}

export function HelpScreen() {
	const query = useQuery(orpc.birTechnical.supportSettings.queryOptions())
	const settings = query.data
	return (
		<Panel
			title="Help"
			description="Support channels, hours, and escalation for this installation."
		>
			<section className="space-y-2 text-sm">
				<h2 className="font-semibold">Channels</h2>
				<p className="whitespace-pre-wrap">{settings?.channels || "Not configured yet."}</p>
				<h2 className="font-semibold">Hours</h2>
				<p className="whitespace-pre-wrap">{settings?.hours || "Not configured yet."}</p>
				<h2 className="font-semibold">Escalation</h2>
				<p className="whitespace-pre-wrap">{settings?.escalation || "Not configured yet."}</p>
			</section>
			<p className="text-sm">
				<a className="underline" href="/accounting/support-tickets">
					Open a support ticket
				</a>
			</p>
		</Panel>
	)
}

export function SupportTicketScreen({ companyId }: { companyId: string }) {
	const query = useQuery(
		orpc.birTechnical.tickets.queryOptions({ input: { companyId }, enabled: Boolean(companyId) })
	)
	const create = useMutation(orpc.birTechnical.createTicket.mutationOptions())
	const [subject, setSubject] = useState("")
	const [body, setBody] = useState("")
	return (
		<Panel title="Support tickets" description="Tickets are saved for this workspace.">
			<form
				className="grid gap-3"
				onSubmit={event => {
					event.preventDefault()
					create.mutate({ companyId, subject, body }, { onSuccess: () => query.refetch() })
				}}
			>
				<Label htmlFor="ticket-subject">Subject</Label>
				<Input
					id="ticket-subject"
					value={subject}
					onChange={event => setSubject(event.target.value)}
				/>
				<Label htmlFor="ticket-body">Details</Label>
				<Textarea id="ticket-body" value={body} onChange={event => setBody(event.target.value)} />
				<Button type="submit">Submit ticket</Button>
			</form>
			<ul className="space-y-2 text-sm">
				{(query.data ?? []).map(ticket => (
					<li key={ticket.id} className="rounded-md border p-3">
						<strong>{ticket.subject}</strong> · {ticket.status}
						<p>{ticket.body}</p>
					</li>
				))}
			</ul>
		</Panel>
	)
}
