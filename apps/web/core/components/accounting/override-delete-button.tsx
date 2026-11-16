"use client"

import { useEffect, useId, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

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
import { Textarea } from "@/core/components/ui/textarea"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { getApiUrl } from "@/core/lib/utils"
import { authClient } from "@/services/better-auth/auth-client"
import { notifyWorkspaceRefresh } from "@/services/realtime/workspace-events"

export type OverrideDeleteKind =
	| "sales-invoice"
	| "purchase-invoice"
	| "purchase-order"
	| "receipt"
	| "payment"
	| "book-entry"
	| "journal-entry"

type Impact = { label: string; count: number }
type Preview = {
	kind: OverrideDeleteKind
	id: number
	reference: string
	companyId: string
	companyName: string
	token: string
	summary: Impact[]
	warnings: string[]
}

function isImpact(value: unknown): value is Impact {
	if (!value || typeof value !== "object") return false
	const row = value as Partial<Impact>
	return (
		typeof row.label === "string" &&
		row.label.trim().length > 0 &&
		Number.isSafeInteger(row.count) &&
		Number(row.count) >= 0
	)
}

function isPreview(
	value: unknown,
	kind: OverrideDeleteKind,
	id: number,
	companyId: string
): value is Preview {
	if (!value || typeof value !== "object") return false
	const preview = value as Partial<Preview>
	return (
		preview.kind === kind &&
		preview.id === id &&
		preview.companyId === companyId &&
		typeof preview.companyName === "string" &&
		typeof preview.reference === "string" &&
		preview.reference.trim().length > 0 &&
		typeof preview.token === "string" &&
		/^[a-f0-9]{64}$/.test(preview.token) &&
		Array.isArray(preview.summary) &&
		preview.summary.every(isImpact) &&
		Array.isArray(preview.warnings) &&
		preview.warnings.every(warning => typeof warning === "string")
	)
}

async function request(path: string, signal: AbortSignal, body?: unknown) {
	const abort = new AbortController()
	const cancel = () => abort.abort()
	if (signal.aborted) cancel()
	else signal.addEventListener("abort", cancel, { once: true })
	let timedOut = false
	let receivedResponse = false
	const timer = setTimeout(
		() => {
			timedOut = true
			abort.abort()
		},
		path === "execute" ? 60_000 : 30_000
	)
	try {
		const response = await fetch(`${getApiUrl()}/accounting/override-delete/${path}`, {
			method: body === undefined ? "GET" : "POST",
			credentials: "include",
			cache: "no-store",
			signal: abort.signal,
			headers: { "Content-Type": "application/json" },
			...(body === undefined ? {} : { body: JSON.stringify(body) }),
		})
		receivedResponse = true
		const result: unknown = await response.json().catch(() => null)
		if (timedOut) throw new Error("Request timed out")
		if (!response.ok)
			throw new Error(
				getApiErrorMessage(result, "Unable to review or delete this record. Please try again.")
			)
		return result
	} catch (cause) {
		if (timedOut)
			throw new Error(
				path === "execute"
					? "The deletion request timed out. Reload the workspace to check whether it completed before reviewing again."
					: "The deletion review timed out. Please try reviewing the record again."
			)
		if (path === "execute" && !receivedResponse && !signal.aborted)
			throw new Error(
				"The deletion result could not be confirmed. Reload the workspace to check whether it completed before reviewing again."
			)
		throw cause
	} finally {
		clearTimeout(timer)
		signal.removeEventListener("abort", cancel)
	}
}

export function OverrideDeleteButton({
	kind,
	id,
	reference,
	onDeleted,
}: {
	kind: OverrideDeleteKind
	id: number
	reference?: string | null
	onDeleted?: () => void
}) {
	const { data: session, isPending } = authClient.useSession()
	const user = session?.user as
		| {
				id?: string
				companyId?: string | null
				isReadOnlyWorkspace?: boolean
				workspaceRole?: string
		  }
		| undefined
	const companyId = user?.companyId ?? ""
	const scope = `${user?.id ?? ""}:${companyId}:${kind}:${id}`
	const currentScope = useRef(scope)
	currentScope.current = scope
	const alive = useRef(true)
	const controller = useRef<AbortController | null>(null)
	const revision = useRef(0)
	const pending = useRef<"preview" | "execute" | null>(null)
	const [open, setOpen] = useState(false)
	const [phase, setPhase] = useState<"preview" | "execute" | null>(null)
	const [preview, setPreview] = useState<Preview | null>(null)
	const [confirmation, setConfirmation] = useState("")
	const [reason, setReason] = useState("")
	const [error, setError] = useState<string | null>(null)
	const fieldId = useId()
	const queryClient = useQueryClient()
	const access = useQuery({
		queryKey: ["accounting-override-delete-access", user?.id, companyId],
		enabled: Boolean(
			!isPending &&
			user?.id &&
			companyId &&
			!user.isReadOnlyWorkspace &&
			user.workspaceRole !== "viewer"
		),
		queryFn: async ({ signal }) => {
			const result = await request("access", signal)
			if (!result || typeof result !== "object") return false
			const permission = result as { allowed?: unknown; companyId?: unknown }
			return permission.allowed === true && permission.companyId === companyId
		},
		staleTime: 30_000,
		retry: false,
	})
	const allowed =
		access.data === true &&
		!isPending &&
		!user?.isReadOnlyWorkspace &&
		user?.workspaceRole !== "viewer"

	useEffect(() => {
		alive.current = true
		return () => {
			alive.current = false
			controller.current?.abort()
		}
	}, [])
	useEffect(() => {
		revision.current++
		controller.current?.abort()
		pending.current = null
		setPhase(null)
		setOpen(false)
		setPreview(null)
		setConfirmation("")
		setReason("")
		setError(null)
	}, [scope])

	const current = (source: string, version: number) =>
		alive.current && currentScope.current === source && revision.current === version

	async function loadPreview(resetReason: boolean) {
		if (!allowed || pending.current || !Number.isSafeInteger(id) || id <= 0) return
		const source = scope
		const version = ++revision.current
		const abort = new AbortController()
		controller.current?.abort()
		controller.current = abort
		pending.current = "preview"
		setPhase("preview")
		setOpen(true)
		setPreview(null)
		setConfirmation("")
		if (resetReason) setReason("")
		setError(null)
		try {
			const result = await request("preview", abort.signal, { kind, id })
			if (!current(source, version)) return
			if (!isPreview(result, kind, id, companyId))
				throw new Error(
					"The record and its deletion impact could not be verified. Review it again."
				)
			setPreview(result)
		} catch (cause) {
			if (current(source, version) && !abort.signal.aborted)
				setError(cause instanceof Error ? cause.message : "Unable to review this record.")
		} finally {
			if (current(source, version)) {
				pending.current = null
				setPhase(null)
			}
		}
	}

	const canDelete = Boolean(
		allowed &&
		preview &&
		confirmation.trim() === preview.reference.trim() &&
		reason.trim().length >= 10 &&
		!phase
	)
	async function execute() {
		if (!canDelete || !preview || pending.current) return
		const source = scope
		const version = ++revision.current
		const abort = new AbortController()
		controller.current = abort
		pending.current = "execute"
		setPhase("execute")
		setError(null)
		try {
			const result = await request("execute", abort.signal, {
				kind,
				id,
				token: preview.token,
				confirmation: confirmation.trim(),
				reason: reason.trim(),
			})
			if (!current(source, version)) return
			if (
				!result ||
				typeof result !== "object" ||
				(result as { deleted?: unknown }).deleted !== true
			)
				throw new Error(
					"The deletion could not be confirmed. Reload the workspace to check whether it completed before reviewing again."
				)
			setPreview(null)
			setOpen(false)
			setConfirmation("")
			setReason("")
			toast.success("Record deleted. Related accounting records are being refreshed.")
			notifyWorkspaceRefresh()
			onDeleted?.()
			await queryClient.invalidateQueries().catch(() => {
				toast.error(
					"The record was deleted, but some views could not refresh. Reload the workspace."
				)
			})
		} catch (cause) {
			if (current(source, version) && !abort.signal.aborted) {
				setPreview(null)
				setConfirmation("")
				setError(
					cause instanceof Error ? cause.message : "Unable to delete this record. Review it again."
				)
			}
		} finally {
			if (current(source, version)) {
				pending.current = null
				setPhase(null)
			}
		}
	}

	if (!allowed) return null
	return (
		<>
			<Button
				type="button"
				size="sm"
				variant="ghost"
				className="text-destructive hover:bg-destructive/10"
				aria-label={`Override delete ${reference || "record"}`}
				onClick={() => void loadPreview(true)}
			>
				Override delete
			</Button>
			<Dialog
				open={open}
				disablePointerDismissal={phase === "execute"}
				onOpenChange={(next, details) => {
					if (pending.current === "execute") {
						details.cancel()
						return
					}
					if (!next) {
						revision.current++
						controller.current?.abort()
						pending.current = null
						setPhase(null)
						setPreview(null)
					}
					setOpen(next)
				}}
			>
				<DialogContent
					className="sm:max-w-lg"
					showCloseButton={phase !== "execute"}
					aria-busy={Boolean(phase)}
				>
					<DialogHeader>
						<DialogTitle>Override delete?</DialogTitle>
						<DialogDescription>
							Remove a mistaken record and the related entries listed below. Accounting balances and
							reports will change. Your reason is recorded in the audit trail.
						</DialogDescription>
					</DialogHeader>
					{phase === "preview" ? (
						<p role="status" className="text-muted-foreground flex items-center gap-2 text-sm">
							<span
								aria-hidden="true"
								className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none"
							/>
							Reviewing linked records…
						</p>
					) : null}
					{preview ? (
						<>
							<div className="space-y-1 rounded-lg border p-3 text-sm">
								<p className="font-medium break-words">{preview.reference}</p>
								<p className="text-muted-foreground">{preview.companyName}</p>
							</div>
							<div className="space-y-2 text-sm">
								<p className="font-medium">Records affected</p>
								<ul className="space-y-1">
									{preview.summary.map((item, index) => (
										<li
											key={`${item.label}:${index}`}
											className="flex items-start justify-between gap-3"
										>
											<span>{item.label}</span>
											<span className="font-medium tabular-nums">{item.count}</span>
										</li>
									))}
								</ul>
							</div>
							{preview.warnings.length ? (
								<div className="border-destructive/30 bg-destructive/5 space-y-1 rounded-lg border p-3 text-sm">
									{preview.warnings.map((warning, index) => (
										<p key={index}>{warning}</p>
									))}
								</div>
							) : null}
							<div className="space-y-2">
								<Label htmlFor={`${fieldId}-reason`}>Reason for deleting</Label>
								<Textarea
									id={`${fieldId}-reason`}
									value={reason}
									onChange={event => setReason(event.target.value)}
									disabled={Boolean(phase)}
									minLength={10}
									maxLength={2000}
									placeholder="Explain the mistake (at least 10 characters)"
								/>
							</div>
							<div className="space-y-2">
								<Label htmlFor={`${fieldId}-confirmation`}>
									Type {preview.reference} to confirm
								</Label>
								<Input
									id={`${fieldId}-confirmation`}
									value={confirmation}
									onChange={event => setConfirmation(event.target.value)}
									disabled={Boolean(phase)}
									autoComplete="off"
								/>
							</div>
						</>
					) : null}
					{error ? (
						<p role="alert" className="text-destructive text-sm">
							{error}
						</p>
					) : null}
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							disabled={phase === "execute"}
							onClick={() => {
								if (pending.current === "execute") return
								revision.current++
								controller.current?.abort()
								pending.current = null
								setPhase(null)
								setOpen(false)
								setPreview(null)
							}}
						>
							Cancel
						</Button>
						{!preview ? (
							<Button
								type="button"
								variant="outline"
								disabled={Boolean(phase)}
								onClick={() => void loadPreview(false)}
							>
								Review again
							</Button>
						) : (
							<Button
								type="button"
								variant="destructive"
								disabled={!canDelete}
								onClick={() => void execute()}
							>
								{phase === "execute" ? (
									<>
										<span
											aria-hidden="true"
											className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none"
										/>
										<span role="status">Deleting…</span>
									</>
								) : (
									"Override delete"
								)}
							</Button>
						)}
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	)
}
