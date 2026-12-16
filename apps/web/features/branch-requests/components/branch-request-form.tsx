"use client"

import { useRef, useState, type CSSProperties, type FormEvent } from "react"
import type { Route } from "next"
import { useRouter, useSearchParams } from "next/navigation"
import { Cancel01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import {
	BRANCH_DETAIL_LABELS,
	BRANCH_DOCUMENT_LABELS,
	BRANCH_DOCUMENT_MAX_BYTES,
	BRANCH_REQUIRED_DOCUMENTS,
	BranchDocumentKindSchema,
	BranchRequestDetailsSchema,
	type BranchDocumentKind,
	type BranchRequest,
	type BranchRequestDetails,
	type BranchRequestItem,
} from "@repo/contracts"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { LinkButton } from "@/core/components/ui/link-button"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { cn } from "@/core/lib/utils"
import { orpc } from "@/services/orpc/client"
import {
	DocumentDropzone,
	DocumentFiles,
} from "@/features/landing/components/marketing-onboarding-documents"

import { submitBranchRequest } from "../lib/branch-requests"

const BRANCHES = "/settings/branches"
/** The shared document boxes read this marketing colour. */
const documentTheme = { "--marketing-border": "var(--border)" } as CSSProperties

const documentHelp: Record<BranchDocumentKind, string> = {
	"bir-registration": "BIR issues a separate certificate for each branch.",
	"bir-notification": "For example, the letter you filed with BIR and their receiving stamp.",
	"pti-document": "The permit document BIR issued for this branch, if you already have it.",
}

const fields: {
	key: keyof BranchRequestDetails
	help?: string
	maxLength: number
	numeric?: boolean
	wide?: boolean
}[] = [
	{ key: "code", help: "001 for your first branch, then 002", maxLength: 3, numeric: true },
	{
		key: "tinBranchSuffix",
		help: "The last five digits on the branch’s COR",
		maxLength: 5,
		numeric: true,
	},
	{ key: "name", maxLength: 160, wide: true },
	{ key: "address", help: "Exactly as it appears on the branch’s COR", maxLength: 300, wide: true },
	{ key: "rdo", help: "For example, RDO 39 South Quezon City", maxLength: 120, wide: true },
]

export function BranchRequestForm() {
	const params = useSearchParams()
	const requestId = params.get("id")
	const branchId = Number(params.get("branch")) || undefined
	// Opened to send once, so nothing refetches under what the client is typing.
	const once = { staleTime: Infinity, refetchOnWindowFocus: false, gcTime: 0 } as const
	const directory = useQuery({ ...orpc.einvoiceFunctional.branchDirectory.queryOptions(), ...once })
	const requests = useQuery({ ...orpc.branchRequests.list.queryOptions(), ...once })
	const failed = directory.error ?? requests.error

	let content
	if (failed)
		content = (
			<div role="alert" className="space-y-3 rounded-xl border p-5 text-sm">
				<p>{getApiErrorMessage(failed, "We couldn’t open the branch request form.")}</p>
				<Button
					variant="outline"
					onClick={() => void Promise.all([directory.refetch(), requests.refetch()])}
				>
					Try again
				</Button>
			</div>
		)
	else if (!directory.data || !requests.data)
		content = (
			<p role="status" className="text-muted-foreground text-sm">
				Opening the form…
			</p>
		)
	else {
		const request = requests.data.find(item => item.id === requestId)
		const branch = directory.data.branches.find(item => item.id === branchId)
		const open = requests.data.find(item => branchId && item.branchId === branchId)
		const blocked = !directory.data.canWrite
			? "Only a company administrator can request a branch."
			: requestId && !request
				? "This request was already decided or cancelled."
				: branchId && !branch
					? "That branch was not found in this company."
					: open
						? "A change request for this branch is already open."
						: undefined
		content = blocked ? (
			<div role="status" className="space-y-3 rounded-xl border p-5 text-sm">
				<p>{blocked}</p>
				<LinkButton href={BRANCHES} variant="outline">
					Back to Branches
				</LinkButton>
			</div>
		) : (
			<RequestForm
				request={request}
				branch={
					branch && {
						id: branch.id,
						details: {
							code: branch.code,
							tinBranchSuffix: (branch.tinBranchSuffix || branch.code).padStart(5, "0"),
							name: branch.name,
							address: branch.address,
							rdo: "",
						},
					}
				}
			/>
		)
	}

	const isChange = Boolean(branchId)
	const opened = requests.data?.find(item => item.id === requestId)
	return (
		<main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 sm:px-6">
			<header className="space-y-1">
				<h1 className="text-2xl font-semibold tracking-tight">
					{requestId
						? opened?.status === "submitted"
							? "Edit your branch request"
							: "Correct your branch request"
						: isChange
							? "Request a branch change"
							: "Request a new branch"}
				</h1>
				<p className="text-muted-foreground text-sm">
					{isChange
						? "We check the change against the branch’s BIR registration. The current details stay in use until it’s approved."
						: "We check the branch against its BIR registration. You can issue invoices from it after it’s approved."}
				</p>
			</header>
			{content}
		</main>
	)
}

function RequestForm({
	request,
	branch,
}: {
	request?: BranchRequest
	branch?: { id: number; details: BranchRequestDetails }
}) {
	const router = useRouter()
	const queryClient = useQueryClient()
	const [details, setDetails] = useState<Partial<BranchRequestDetails>>(
		request?.details ?? branch?.details ?? {}
	)
	const [files, setFiles] = useState<Partial<Record<BranchDocumentKind, File>>>({})
	const [removed, setRemoved] = useState<BranchDocumentKind[]>([])
	const [errors, setErrors] = useState<Partial<Record<BranchRequestItem, string>>>({})
	const [formError, setFormError] = useState("")
	const [sending, setSending] = useState(false)
	const inFlight = useRef(false)
	// Waiting for review: earlier corrections, if any, were already answered.
	const editing = request?.status === "submitted"
	const keepsCode = Boolean(branch) || request?.type === "change"
	const suffix =
		details.tinBranchSuffix ?? (/^\d{3}$/.test(details.code ?? "") ? `00${details.code}` : "")
	const saved = (kind: BranchDocumentKind) =>
		removed.includes(kind) ? undefined : request?.documents.find(item => item.kind === kind)

	function choose(kind: BranchDocumentKind, file: File) {
		const error =
			file.size === 0 || file.size > BRANCH_DOCUMENT_MAX_BYTES
				? "Choose a file up to 5 MB."
				: /\.(pdf|jpe?g|png)$/iu.test(file.name)
					? undefined
					: "Choose a PDF, JPG or PNG."
		setErrors(current => ({ ...current, [kind]: error }))
		if (!error) setFiles(current => ({ ...current, [kind]: file }))
	}

	async function send(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		if (inFlight.current) return
		setFormError("")
		const parsed = BranchRequestDetailsSchema.safeParse({
			code: "",
			name: "",
			address: "",
			rdo: "",
			...details,
			tinBranchSuffix: suffix,
		})
		const found: typeof errors = {}
		for (const issue of parsed.error?.issues ?? [])
			found[issue.path[0] as keyof BranchRequestDetails] ??= issue.message
		for (const kind of BRANCH_REQUIRED_DOCUMENTS)
			if (!files[kind] && !saved(kind)) found[kind] = "Upload this document to continue."
		setErrors(found)
		const first = Object.keys(found)[0]
		if (first || !parsed.success) {
			const target = document.getElementById(`branch-${first}`)
			target?.focus({ preventScroll: true })
			target?.scrollIntoView({ block: "center" })
			return
		}
		inFlight.current = true
		setSending(true)
		try {
			await submitBranchRequest(
				{
					id: request?.id,
					version: request?.version,
					branchId: branch?.id,
					details: parsed.data,
					keep: BranchDocumentKindSchema.options.filter(kind => !files[kind] && saved(kind)),
				},
				files
			)
			await Promise.all([
				queryClient.invalidateQueries({ queryKey: orpc.branchRequests.list.key() }),
				queryClient.invalidateQueries({
					queryKey: orpc.einvoiceFunctional.branchDirectory.key(),
				}),
			])
			router.push(BRANCHES as Route)
		} catch (error) {
			setFormError(
				`${getApiErrorMessage(error, "The request could not be sent.")} What you entered is still here.`
			)
			inFlight.current = false
			setSending(false)
		}
	}

	const correction = (item: BranchRequestItem) =>
		editing ? undefined : request?.corrections.find(entry => entry.item === item)
	const notes = (item: BranchRequestItem) => {
		const asked = correction(item)
		return (
			<>
				{asked ? (
					<p className="text-sm text-amber-800 dark:text-amber-200">
						<strong className="font-semibold">Needs correction.</strong> {asked.remark}
					</p>
				) : null}
				{errors[item] ? (
					<p id={`branch-${item}-error`} className="text-destructive text-sm">
						{errors[item]}
					</p>
				) : null}
			</>
		)
	}

	return (
		<form noValidate className="space-y-8" onSubmit={event => void send(event)}>
			{request?.reviewNote && !editing ? (
				<div className="rounded-xl border border-amber-600/30 bg-amber-500/10 p-4 text-sm">
					<p className="font-semibold">Note from our team</p>
					<p className="mt-1 [overflow-wrap:anywhere] whitespace-pre-line">{request.reviewNote}</p>
				</div>
			) : null}

			<fieldset disabled={sending} className="min-w-0">
				<legend className="mb-4 text-base font-semibold">Registered details</legend>
				<div className="grid items-start gap-4 sm:grid-cols-2">
					{fields.map(({ key, help, maxLength, numeric, wide }) => (
						<div key={key} className={cn("space-y-1.5", wide && "sm:col-span-2")}>
							<Label htmlFor={`branch-${key}`}>{BRANCH_DETAIL_LABELS[key]}</Label>
							<Input
								id={`branch-${key}`}
								className="h-10"
								inputMode={numeric ? "numeric" : undefined}
								maxLength={maxLength}
								readOnly={key === "code" && keepsCode}
								value={key === "tinBranchSuffix" ? suffix : (details[key] ?? "")}
								aria-invalid={Boolean(errors[key]) || undefined}
								aria-describedby={errors[key] ? `branch-${key}-error` : undefined}
								onChange={event => {
									const { value } = event.currentTarget
									setDetails(current => ({ ...current, [key]: value }))
								}}
							/>
							{help && !(key === "code" && keepsCode) ? (
								<p className="text-muted-foreground text-xs">{help}</p>
							) : null}
							{notes(key)}
						</div>
					))}
				</div>
			</fieldset>

			<fieldset disabled={sending} className="min-w-0" style={documentTheme}>
				<legend className="mb-4 text-base font-semibold">Documents</legend>
				<div className="space-y-6 [&_ul]:justify-start!">
					{BranchDocumentKindSchema.options.map(kind => {
						const title = BRANCH_DOCUMENT_LABELS[kind]
						const required = BRANCH_REQUIRED_DOCUMENTS.some(item => item === kind)
						const file = files[kind]
						const stored = saved(kind)
						return (
							<div
								key={kind}
								id={`branch-${kind}`}
								tabIndex={-1}
								className="space-y-2 outline-none"
							>
								<div>
									<p className="text-sm font-medium">
										{title}{" "}
										<span className="text-muted-foreground font-normal">
											({required ? "required" : "optional"})
										</span>
									</p>
									<p className="text-muted-foreground text-xs">{documentHelp[kind]}</p>
								</div>
								{notes(kind)}
								{file ? (
									<div className="bg-card flex items-center justify-between gap-3 rounded-xl border px-4 py-2 text-sm">
										<span className="min-w-0 [overflow-wrap:anywhere]">{file.name}</span>
										<Button
											type="button"
											variant="ghost"
											size="icon-lg"
											aria-label={`Remove ${file.name}`}
											onClick={() => setFiles(current => ({ ...current, [kind]: undefined }))}
										>
											<HugeiconsIcon icon={Cancel01Icon} aria-hidden="true" />
										</Button>
									</div>
								) : stored && request ? (
									<DocumentFiles
										title={title}
										documents={[stored]}
										urlOf={id => `/api/v1/branch-requests/${request.id}/documents/${id}`}
										onRemove={() => setRemoved(current => [...current, kind])}
									/>
								) : (
									<DocumentDropzone
										title={title}
										hasFile={false}
										disabled={sending}
										onFile={chosen => choose(kind, chosen)}
									/>
								)}
							</div>
						)
					})}
				</div>
			</fieldset>

			{formError ? (
				<p
					role="alert"
					ref={node => node?.scrollIntoView({ block: "nearest" })}
					className="text-destructive text-sm"
				>
					{formError}
				</p>
			) : null}
			<div className="flex flex-wrap justify-end gap-3 border-t pt-5">
				<LinkButton href={BRANCHES} variant="outline" className="h-11 px-5">
					Back
				</LinkButton>
				<Button type="submit" className="h-11 px-5" disabled={sending}>
					{sending
						? editing
							? "Saving…"
							: "Sending…"
						: editing
							? "Save changes"
							: request
								? "Send again"
								: "Send for approval"}
				</Button>
			</div>
		</form>
	)
}
