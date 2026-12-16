"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"

import { WorkspacePageSkeleton } from "@/core/components/loading/workspace-page-skeleton"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"

import {
	clientWorkspaceRequest,
	type ClientWorkspace,
	type ClientWorkspaceMember,
	type ClientWorkspaceRole,
} from "../api/client-workspaces"
import { useClientWorkspaces } from "./client-workspaces-provider"

const ROLE_LABELS: Record<ClientWorkspaceRole, string> = {
	administrator: "Client administrator",
	accountant: "Accountant (Cashier)",
	viewer: "Viewer",
}

export function ClientWorkspacesPage() {
	const { directory, identity, isLoading, error, isSwitching, reload, switchTo } =
		useClientWorkspaces()
	const [search, setSearch] = useState("")
	const [createOpen, setCreateOpen] = useState(false)
	const [legalName, setLegalName] = useState("")
	const [tradeName, setTradeName] = useState("")
	const [tin, setTin] = useState("")
	const [membersWorkspace, setMembersWorkspace] = useState<ClientWorkspace | null>(null)
	const [deleteWorkspace, setDeleteWorkspace] = useState<ClientWorkspace | null>(null)
	const [deleteName, setDeleteName] = useState("")
	const [staffId, setStaffId] = useState("")
	const [role, setRole] = useState<ClientWorkspaceRole>("accountant")
	const [pending, setPending] = useState<string | null>(null)
	const pendingRef = useRef(false)
	const [actionError, setActionError] = useState<string | null>(null)
	const [notice, setNotice] = useState<string | null>(null)
	const canCreate = directory?.canCreate === true
	const canManage = directory?.canManage === true
	const creationScopeMessage =
		directory?.creationScope === "firm"
			? `This client will be created under ${directory.firm?.name || "your company"}. Your company administrator can see and open it without a staff assignment.`
			: directory?.creationScope === "standalone"
				? "You receive administrator access to this separate client workspace."
				: null
	const members = useQuery({
		queryKey: [
			"client-workspace-members",
			identity.userId,
			identity.sessionId,
			membersWorkspace?.id,
		],
		enabled: canManage && membersWorkspace?.canManage === true,
		queryFn: ({ signal }) =>
			clientWorkspaceRequest<{ members: ClientWorkspaceMember[] }>(
				`/${encodeURIComponent(membersWorkspace!.id)}/members`,
				{ signal }
			),
		retry: false,
	})
	async function perform(key: string, action: () => Promise<void>) {
		if (pendingRef.current) return
		pendingRef.current = true
		setPending(key)
		setActionError(null)
		setNotice(null)
		try {
			await action()
		} catch (cause) {
			setActionError(
				cause instanceof Error ? cause.message : "Unable to update this client workspace."
			)
		} finally {
			pendingRef.current = false
			setPending(null)
		}
	}
	const visible = (directory?.workspaces ?? []).filter(workspace =>
		`${workspace.name} ${workspace.tradeName ?? ""} ${workspace.tin ?? ""}`
			.toLowerCase()
			.includes(search.trim().toLowerCase())
	)
	const deleteTarget = directory?.workspaces.find(workspace => workspace.id === deleteWorkspace?.id)
	const canConfirmDelete = Boolean(
		deleteWorkspace &&
		deleteTarget?.canDelete === true &&
		!deleteTarget.isHome &&
		deleteTarget.id !== identity.companyId &&
		deleteTarget.id !== directory?.activeCompanyId &&
		deleteName.trim() === deleteWorkspace.name.trim() &&
		!pending &&
		!isSwitching
	)
	return (
		<main className="mx-auto w-full min-w-0 max-w-7xl space-y-6 p-4 sm:p-6">
			<div className="flex flex-wrap items-start justify-between gap-4">
				<div>
					<h1 className="text-2xl font-semibold tracking-tight">Client Workspaces</h1>
					<p className="text-muted-foreground mt-2 max-w-2xl text-sm">
						Keep each client’s company profile, books, invoices, and tax returns in its own
						workspace. Switch between your clients whenever you need to.
					</p>
				</div>
				{canCreate ? (
					<Button
						disabled={Boolean(pending) || isSwitching}
						onClick={() => {
							setActionError(null)
							setCreateOpen(true)
						}}
					>
						Add client workspace
					</Button>
				) : null}
			</div>
			{error || actionError ? (
				<div role="alert" className="text-destructive space-y-2 rounded-xl border p-4 text-sm">
					<p>{actionError ?? error}</p>
					{error ? (
						<Button variant="outline" size="sm" onClick={() => void reload()}>
							Retry client list
						</Button>
					) : null}
				</div>
			) : null}
			{notice ? (
				<p role="status" className="bg-primary/5 rounded-xl border p-4 text-sm">
					{notice}
				</p>
			) : null}
			{isLoading ? (
				<WorkspacePageSkeleton pathname="/accounting/client-workspaces" contentOnly />
			) : directory && !directory.workspaces.length ? (
				<section className="bg-card space-y-3 rounded-xl border p-6">
					<h2 className="font-semibold">Add your first client workspace</h2>
					<p className="text-muted-foreground text-sm">
						Create a client using Add client workspace above. Each client has its own company
						profile, books, and tax registration, and you can complete its setup after opening it.
					</p>
				</section>
			) : (
				<>
					{canManage && !directory?.firm?.enabled ? (
						<section className="bg-muted/30 space-y-2 rounded-xl border p-4 text-sm">
							<h2 className="font-semibold">Manage clients from your existing account</h2>
							<p className="text-muted-foreground">
								Adding your first client enables client workspace management for your home company.
								Each new client starts with its own company setup.
							</p>
						</section>
					) : null}
					<div className="flex flex-wrap items-center justify-between gap-3">
						<Input
							className="max-w-md"
							aria-label="Search client workspaces"
							placeholder="Search name or TIN…"
							value={search}
							onChange={event => setSearch(event.target.value)}
						/>
						<span className="text-muted-foreground text-sm">
							{directory?.portfolioInvoiceCount} portfolio invoices · {visible.length} workspace
							{visible.length === 1 ? "" : "s"}
						</span>
					</div>
					<div className="overflow-x-auto rounded-xl border">
						<table className="w-full min-w-[720px] text-left text-sm">
							<thead className="bg-muted/50">
								<tr>
									<th className="p-4">Company</th>
									<th className="p-4">Invoices</th>
									<th className="p-4">TIN</th>
									<th className="p-4">Your access</th>
									<th className="p-4">Status</th>
									<th className="p-4 text-right">Actions</th>
								</tr>
							</thead>
							<tbody>
								{visible.map(workspace => (
									<tr key={workspace.id} className="border-t align-top">
										<td className="p-4">
											<p className="font-medium">{workspace.tradeName || workspace.name}</p>
											{workspace.tradeName && workspace.tradeName !== workspace.name ? (
												<p className="text-muted-foreground mt-1 text-xs">{workspace.name}</p>
											) : null}
											<p className="text-muted-foreground mt-1 text-xs">
												{workspace.isHome ? "Home company" : "Client workspace"}
											</p>
										</td>
										<td className="p-4 tabular-nums">{workspace.invoiceCount}</td>
										<td className="p-4 tabular-nums">{workspace.tin || "Not configured"}</td>
										<td className="p-4">
											{workspace.role
												? ROLE_LABELS[workspace.role]
												: workspace.canEnter
													? "Authorized access"
													: "Management only"}
										</td>
										<td className="space-y-1 p-4">
											<Badge variant="outline">
												{workspace.isArchived
													? "Archived"
													: workspace.onboardingFinished
														? "Active"
														: "Setup in progress"}
											</Badge>
											{workspace.id === directory?.activeCompanyId ? (
												<p className="text-primary text-xs font-medium">Current workspace</p>
											) : null}
										</td>
										<td className="p-4">
											<RowActionsMenu
												label={`Actions for ${workspace.tradeName || workspace.name}`}
											>
												<div className="flex flex-wrap justify-end gap-2">
													{workspace.id === identity.companyId &&
													!workspace.onboardingFinished &&
													workspace.role === "administrator" ? (
														<Button
															size="sm"
															variant="outline"
															render={<Link href="/accounting/company-profile" />}
														>
															Continue setup
														</Button>
													) : (
														<Button
															size="sm"
															variant="outline"
															disabled={
																!workspace.canEnter ||
																workspace.isArchived ||
																workspace.id === identity.companyId ||
																isSwitching ||
																Boolean(pending)
															}
															onClick={() => void switchTo(workspace)}
														>
															{workspace.id === identity.companyId
																? "Current"
																: workspace.onboardingFinished
																	? "Open workspace"
																	: "Continue setup"}
														</Button>
													)}
													{canManage && workspace.canManage === true ? (
														<>
															<Button
																size="sm"
																variant="outline"
																disabled={Boolean(pending)}
																onClick={() => {
																	setActionError(null)
																	setStaffId("")
																	setRole("accountant")
																	setMembersWorkspace(workspace)
																}}
															>
																Staff access
															</Button>
															<Button
																size="sm"
																variant="ghost"
																disabled={
																	Boolean(pending) ||
																	(!workspace.isArchived && workspace.id === identity.companyId)
																}
																title={
																	!workspace.isArchived && workspace.id === identity.companyId
																		? "Switch to another workspace before archiving this client."
																		: undefined
																}
																onClick={() => {
																	if (
																		!window.confirm(
																			`${workspace.isArchived ? "Restore" : "Archive"} ${workspace.name}? Saved records and staff assignments are retained.`
																		)
																	)
																		return
																	void perform(`archive:${workspace.id}`, async () => {
																		await clientWorkspaceRequest(
																			`/${encodeURIComponent(workspace.id)}`,
																			{
																				method: "PATCH",
																				body: {
																					status: workspace.isArchived ? "active" : "archived",
																				},
																			}
																		)
																		await reload()
																		setNotice(
																			workspace.isArchived
																				? "Client workspace restored."
																				: "Client workspace archived. Its records remain saved."
																		)
																	})
																}}
															>
																{workspace.isArchived ? "Restore" : "Archive"}
															</Button>
														</>
													) : null}
													{workspace.canDelete === true && !workspace.isHome ? (
														<Button
															size="sm"
															variant="ghost"
															className="text-destructive hover:bg-destructive/10 hover:text-destructive"
															disabled={
																Boolean(pending) ||
																isSwitching ||
																workspace.id === identity.companyId ||
																workspace.id === directory?.activeCompanyId
															}
															title={
																workspace.id === identity.companyId ||
																workspace.id === directory?.activeCompanyId
																	? "Switch to your home company before deleting this client."
																	: undefined
															}
															onClick={() => {
																setActionError(null)
																setNotice(null)
																setDeleteName("")
																setDeleteWorkspace(workspace)
															}}
														>
															Delete client
														</Button>
													) : null}
												</div>
											</RowActionsMenu>
										</td>
									</tr>
								))}
								{!visible.length ? (
									<tr>
										<td colSpan={5} className="text-muted-foreground p-8 text-center">
											{search
												? "No client workspaces match your search."
												: "No client workspaces are assigned to you yet. Ask your company administrator for access."}
										</td>
									</tr>
								) : null}
							</tbody>
						</table>
					</div>
					<p className="text-muted-foreground text-xs">
						Switching closes unsaved forms. Saved records and offline drafts remain with their
						original client. New client administrators complete Company Profile, Chart of Accounts,
						Tax Configuration, Invoice Template, and Opening Trial Balance.
					</p>
				</>
			)}
			<Dialog
				open={Boolean(deleteWorkspace)}
				onOpenChange={open => {
					if (!open && !pendingRef.current) {
						setDeleteWorkspace(null)
						setDeleteName("")
						setActionError(null)
					}
				}}
			>
				<DialogContent showCloseButton={!pending}>
					<DialogHeader>
						<DialogTitle>Delete client workspace?</DialogTitle>
						<DialogDescription className="wrap-anywhere">
							Deleting {deleteWorkspace?.name} removes it from the workspace list and blocks access
							for everyone. Its accounting records are retained. This action cannot be undone here.
						</DialogDescription>
					</DialogHeader>
					<div className="space-y-2">
						<Label htmlFor="delete-client-name">Type the client name to confirm</Label>
						<p id="delete-client-name-help" className="wrap-anywhere text-sm font-medium">
							{deleteWorkspace?.name}
						</p>
						<Input
							id="delete-client-name"
							aria-describedby="delete-client-name-help"
							value={deleteName}
							onChange={event => setDeleteName(event.target.value)}
							autoComplete="off"
							disabled={Boolean(pending)}
						/>
					</div>
					{actionError ? (
						<p role="alert" className="text-destructive text-sm">
							{actionError}
						</p>
					) : null}
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							disabled={Boolean(pending)}
							onClick={() => {
								setDeleteWorkspace(null)
								setDeleteName("")
								setActionError(null)
							}}
						>
							Cancel
						</Button>
						<Button
							type="button"
							variant="destructive"
							disabled={!canConfirmDelete}
							onClick={() => {
								if (!canConfirmDelete || !deleteWorkspace || pendingRef.current) return
								void perform(`delete:${deleteWorkspace.id}`, async () => {
									await clientWorkspaceRequest(`/${encodeURIComponent(deleteWorkspace.id)}`, {
										method: "DELETE",
										body: { confirmationName: deleteName.trim() },
									})
									setDeleteWorkspace(null)
									setDeleteName("")
									await reload()
									setNotice("Client workspace deleted. Its accounting records are retained.")
								})
							}}
						>
							{pending?.startsWith("delete:") ? (
								<>
									<span
										aria-hidden="true"
										className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none"
									/>
									<span role="status">Deleting…</span>
								</>
							) : (
								"Delete client"
							)}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
			<Dialog
				open={createOpen}
				onOpenChange={value => {
					if (!pending) setCreateOpen(value)
				}}
			>
				<DialogContent className="sm:max-w-lg">
					<DialogHeader>
						<DialogTitle>Add client workspace</DialogTitle>
						<DialogDescription>
							Create a separate set of books for this client. Complete its registration and
							accounting setup after opening it. {creationScopeMessage}
						</DialogDescription>
					</DialogHeader>
					<form
						className="space-y-4"
						onSubmit={event => {
							event.preventDefault()
							if (!canCreate || !legalName.trim()) return
							void perform("create", async () => {
								const created = await clientWorkspaceRequest<{ companyId: string }>("", {
									method: "POST",
									body: {
										legalName: legalName.trim(),
										...(tradeName.trim() ? { tradeName: tradeName.trim() } : {}),
										...(tin.trim() ? { tin: tin.trim() } : {}),
									},
								})
								if (!created?.companyId)
									throw new Error(
										"The new workspace could not be confirmed. Reload the client list before trying again."
									)
								await reload()
								setSearch("")
								setCreateOpen(false)
								setLegalName("")
								setTradeName("")
								setTin("")
								setNotice(
									"Client workspace created. Choose Continue setup to enter its own company and tax registration details."
								)
							})
						}}
					>
						<div className="space-y-2">
							<Label htmlFor="client-legal-name">Registered / legal name</Label>
							<Input
								id="client-legal-name"
								value={legalName}
								onChange={event => setLegalName(event.target.value)}
								required
								maxLength={200}
								disabled={Boolean(pending)}
							/>
						</div>
						<div className="space-y-2">
							<Label htmlFor="client-trade-name">Trade name (optional)</Label>
							<Input
								id="client-trade-name"
								value={tradeName}
								onChange={event => setTradeName(event.target.value)}
								maxLength={200}
								disabled={Boolean(pending)}
							/>
						</div>
						<div className="space-y-2">
							<Label htmlFor="client-tin">TIN (optional)</Label>
							<Input
								id="client-tin"
								value={tin}
								onChange={event => setTin(event.target.value)}
								maxLength={30}
								disabled={Boolean(pending)}
							/>
							<p className="text-muted-foreground text-xs">
								Use the client’s registration details. You can complete these in Company Profile.
							</p>
						</div>
						{actionError ? (
							<p role="alert" className="text-destructive text-sm">
								{actionError}
							</p>
						) : null}
						<DialogFooter>
							<Button
								type="button"
								variant="outline"
								disabled={Boolean(pending)}
								onClick={() => setCreateOpen(false)}
							>
								Cancel
							</Button>
							<Button type="submit" disabled={Boolean(pending) || !legalName.trim()}>
								{pending === "create" ? "Creating…" : "Create client workspace"}
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>
			<Dialog
				open={Boolean(membersWorkspace)}
				onOpenChange={value => {
					if (!value && !pending) setMembersWorkspace(null)
				}}
			>
				<DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
					<DialogHeader>
						<DialogTitle>
							Staff access — {membersWorkspace?.tradeName || membersWorkspace?.name}
						</DialogTitle>
						<DialogDescription>
							Assign existing staff from your home company to this client. Client access does not
							grant access to your other clients.
						</DialogDescription>
					</DialogHeader>
					{members.isPending ? (
						<p role="status" className="text-muted-foreground text-sm">
							Loading assigned staff…
						</p>
					) : members.isError ? (
						<div role="alert" className="text-destructive space-y-2 text-sm">
							<p>{members.error.message}</p>
							<Button variant="outline" size="sm" onClick={() => void members.refetch()}>
								Retry assigned staff
							</Button>
						</div>
					) : (
						<div className="space-y-2">
							{(members.data?.members ?? []).map(member => (
								<div
									key={member.userId}
									className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm"
								>
									<div>
										<p className="font-medium">{member.name || member.email}</p>
										<p className="text-muted-foreground text-xs">
											{member.email} · {ROLE_LABELS[member.role]}
										</p>
									</div>
									<Button
										size="sm"
										variant="outline"
										disabled={Boolean(pending)}
										onClick={() => {
											if (
												!membersWorkspace ||
												!window.confirm(
													`Remove ${member.name || member.email} from this client? Their saved accounting records are retained.`
												)
											)
												return
											void perform(`remove:${member.userId}`, async () => {
												await clientWorkspaceRequest(
													`/${encodeURIComponent(membersWorkspace.id)}/members/${encodeURIComponent(member.userId)}`,
													{ method: "DELETE" }
												)
												await members.refetch()
												await reload()
											})
										}}
									>
										Remove access
									</Button>
								</div>
							))}
							{!members.data?.members.length ? (
								<p className="text-muted-foreground text-sm">
									No explicit staff assignments yet. Home-company administrators retain client
									management access.
								</p>
							) : null}
						</div>
					)}
					<form
						className="space-y-4 border-t pt-4"
						onSubmit={event => {
							event.preventDefault()
							if (!canManage || membersWorkspace?.canManage !== true || !staffId) return
							void perform("assign", async () => {
								await clientWorkspaceRequest(
									`/${encodeURIComponent(membersWorkspace.id)}/members`,
									{ method: "POST", body: { userId: staffId, role } }
								)
								await members.refetch()
								await reload()
								setStaffId("")
							})
						}}
					>
						<div className="space-y-2">
							<Label htmlFor="client-staff-user">Staff member</Label>
							<select
								id="client-staff-user"
								className="border-input bg-background h-10 w-full rounded-md border px-3 text-sm"
								value={staffId}
								onChange={event => setStaffId(event.target.value)}
								required
								disabled={Boolean(pending)}
							>
								<option value="">Choose a home-company staff member</option>
								{(directory?.staff ?? []).map(staff => (
									<option key={staff.id} value={staff.id}>
										{staff.name || staff.email} — {staff.email}
									</option>
								))}
							</select>
						</div>
						<div className="space-y-2">
							<Label htmlFor="client-staff-role">Client role</Label>
							<select
								id="client-staff-role"
								className="border-input bg-background h-10 w-full rounded-md border px-3 text-sm"
								value={role}
								onChange={event => setRole(event.target.value as ClientWorkspaceRole)}
								disabled={Boolean(pending)}
							>
								{Object.entries(ROLE_LABELS).map(([value, label]) => (
									<option key={value} value={value}>
										{label}
									</option>
								))}
							</select>
							<p className="text-muted-foreground text-xs">
								Administrators manage this client’s setup. Accountants work on permitted records.
								Viewers have read access.
							</p>
						</div>
						{!directory?.staff.length ? (
							<p className="text-muted-foreground text-sm">
								Add staff in your home company’s User Management first.
							</p>
						) : null}
						{actionError ? (
							<p role="alert" className="text-destructive text-sm">
								{actionError}
							</p>
						) : null}
						<DialogFooter>
							<Button
								type="button"
								variant="outline"
								disabled={Boolean(pending)}
								onClick={() => setMembersWorkspace(null)}
							>
								Close
							</Button>
							<Button type="submit" disabled={Boolean(pending) || !staffId}>
								{pending === "assign" ? "Saving…" : "Save client access"}
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>
		</main>
	)
}
