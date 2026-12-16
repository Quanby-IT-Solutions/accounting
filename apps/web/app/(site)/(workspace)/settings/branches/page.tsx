"use client"

import { useRef, useState, type FormEvent } from "react"
import { Add01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useMutation, useQuery } from "@tanstack/react-query"

import { WorkspacePageSkeleton } from "@/core/components/loading/workspace-page-skeleton"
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
import { LinkButton } from "@/core/components/ui/link-button"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { orpc } from "@/services/orpc/client"
import { useOptionalBranchWorkspaces } from "@/features/branch-workspaces/components/branch-workspaces-provider"
import {
	formatSerial,
	MAX_INVOICE_SERIAL,
	serialCount,
	serialError,
	serialGuide,
	typeSerial,
} from "@/features/sales-invoice-official-receipt/lib/invoice-numbering"

import { BranchTable } from "./branch-table"

const DOCUMENT_TYPES = [
	{ value: "sales_invoice", label: "Sales invoice" },
	{ value: "service_invoice", label: "Service invoice" },
	{ value: "commercial_invoice", label: "Commercial invoice" },
] as const

type DocumentType = (typeof DOCUMENT_TYPES)[number]["value"]
type Editor = { kind: "add" } | { kind: "edit" | "series"; branchId: number }

export default function BranchSettingsPage() {
	const workspace = useOptionalBranchWorkspaces()
	const directory = useQuery(orpc.einvoiceFunctional.branchDirectory.queryOptions())
	const saveBranch = useMutation(orpc.einvoiceFunctional.saveBranch.mutationOptions())
	const saveSeries = useMutation(orpc.einvoiceFunctional.saveBranchSeries.mutationOptions())
	const data = directory.data
	const branches = data?.branches ?? []
	const series = data?.series ?? []
	const canWrite = data?.ready === true && data.canWrite
	// New branches and registration changes wait for approval. The main branch comes
	// from the Company Profile, so nobody adds it.
	const approvalRequired = data?.approvalRequired === true

	const [editor, setEditor] = useState<Editor | null>(null)
	const [registration, setRegistration] = useState<{
		code?: string
		name?: string
		address?: string
		tinSuffix?: string
	}>({})
	const [selectedType, setDocumentType] = useState<DocumentType | null>(null)
	const [numbering, setNumbering] = useState<{
		startNo?: string
		endNo?: string
		ptuNo?: string
	}>({})
	const [formError, setFormError] = useState<string | null>(null)
	const [notice, setNotice] = useState<string | null>(null)
	const saveInFlight = useRef(false)
	const saving = saveBranch.isPending || saveSeries.isPending

	const branch =
		editor && editor.kind !== "add" ? branches.find(row => row.id === editor.branchId) : null
	const isSeries = editor?.kind === "series"
	const isAdd = editor?.kind === "add"
	const code = branch?.code ?? registration.code ?? ""
	const name = registration.name ?? branch?.name ?? ""
	const address = registration.address ?? branch?.address ?? ""
	const tinSuffix =
		registration.tinSuffix ??
		branch?.tinBranchSuffix ??
		(/^\d{3}$/.test(code) ? code.padStart(5, "0") : "")
	const branchSeries = series.filter(
		row => row.branchCode === code && row.source === (code === "000" ? "company" : "branch")
	)
	const documentType =
		selectedType ??
		DOCUMENT_TYPES.find(option => branchSeries.some(row => row.documentType === option.value))
			?.value ??
		data?.newSeries?.documentType ??
		"sales_invoice"
	const currentSeries = branchSeries.find(row => row.documentType === documentType)
	const readOnlySeries = isSeries && (code === "000" || !canWrite)
	const hasUsedNumbers =
		currentSeries &&
		((currentSeries.lastIssued !== null && currentSeries.lastIssued !== undefined) ||
			currentSeries.nextNo > currentSeries.startNo)

	const digits = data?.invoiceNumberDigits
	const savedNumber = (value?: number) => (value === undefined ? "" : formatSerial(value, digits))
	const startNo = numbering.startNo ?? savedNumber(currentSeries?.startNo)
	const endNo = numbering.endNo ?? savedNumber(currentSeries?.endNo)

	function openEditor(next: Editor, type: DocumentType | null = null) {
		setRegistration({})
		setNumbering({})
		setFormError(null)
		setDocumentType(type)
		setEditor(next)
	}

	function closeEditor() {
		if (!saveInFlight.current) setEditor(null)
	}

	async function save(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		if (!editor || !canWrite || readOnlySeries || saveInFlight.current || (!isAdd && !branch))
			return
		setFormError(null)
		setNotice(null)
		saveInFlight.current = true
		try {
			if (isSeries) {
				const startText = startNo
				const endText = endNo
				const lengthError = digits
					? (serialError("Starting number", startText, digits) ??
						serialError("Last allowed number", endText, digits))
					: null
				if (lengthError) {
					setFormError(lengthError)
					return
				}
				const start = Number(startText)
				const end = Number(endText)
				if (
					![startText, endText].every(value => /^\d+$/.test(value.trim())) ||
					![start, end].every(
						value => Number.isSafeInteger(value) && value >= 1 && value <= MAX_INVOICE_SERIAL
					)
				) {
					setFormError("Enter whole numbers from 1 to 999,999,999,999 for the invoice range.")
					return
				}
				if (end < start) {
					setFormError("Last allowed number cannot be lower than the starting number.")
					return
				}
				await saveSeries.mutateAsync({
					branchCode: code,
					documentType,
					prefix: currentSeries?.prefix.trim() || undefined,
					startNo: start,
					nextNo: currentSeries?.nextNo ?? start,
					endNo: end,
					ptuNo: numbering.ptuNo?.trim(),
				})
			} else {
				if (!/^\d{3}$/.test(code)) {
					setFormError("Use a three-digit branch code. 000 is the head office.")
					return
				}
				if (!name.trim() || !address.trim()) {
					setFormError("Enter the branch name and address.")
					return
				}
				await saveBranch.mutateAsync({
					id: branch?.id,
					code,
					name: name.trim(),
					address: address.trim(),
					tinBranchSuffix: tinSuffix.trim() || undefined,
				})
			}
		} catch (error) {
			setFormError(
				isSeries
					? `${getApiErrorMessage(error, "Unable to save the invoice series.")} Your entries are kept. Review the current series and next unused number before retrying.`
					: getApiErrorMessage(error, "Unable to save the branch.")
			)
			return
		} finally {
			saveInFlight.current = false
		}

		setEditor(null)
		const message = isSeries
			? "Invoice series saved."
			: isAdd
				? data.actorBranchId === null || data.actorBranchId === undefined
					? "Branch added. Use Manage series to set up its invoice numbering."
					: "Branch added. Select it in Branch workspace to set up its invoice numbering."
				: "Branch registration saved."
		setNotice(message)
		const results = await Promise.allSettled([
			directory.refetch({ throwOnError: true }),
			!isSeries ? workspace?.refreshDirectory() : undefined,
		])
		if (results.some(result => result.status === "rejected"))
			setNotice(`${message} Reload the workspace if the change is not visible.`)
	}

	const title = isSeries
		? readOnlySeries
			? "View invoice series"
			: "Manage invoice series"
		: isAdd
			? "Add branch"
			: "Edit branch"

	return (
		<main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6">
			<header className="flex flex-wrap items-start justify-between gap-4">
				<div className="space-y-1">
					<h1 className="text-2xl font-semibold tracking-tight">Branches</h1>
					<p className="text-muted-foreground text-sm">
						Manage branch registrations and invoice numbering.
					</p>
				</div>
				{canWrite && approvalRequired ? (
					<LinkButton href="/settings/branches/request" variant="default">
						<HugeiconsIcon icon={Add01Icon} aria-hidden="true" />
						Request new branch
					</LinkButton>
				) : canWrite ? (
					<Button type="button" onClick={() => openEditor({ kind: "add" })}>
						<HugeiconsIcon icon={Add01Icon} aria-hidden="true" />
						Add branch
					</Button>
				) : null}
			</header>

			{notice ? (
				<p role="status" className="text-muted-foreground text-sm">
					{notice}
				</p>
			) : null}

			{directory.isLoading ? (
				<WorkspacePageSkeleton pathname="/settings/branches" contentOnly />
			) : directory.isError ? (
				<div role="alert" className="border-destructive/40 bg-destructive/10 rounded-lg border p-4">
					<p className="text-destructive text-sm">
						{getApiErrorMessage(directory.error, "Branches could not be loaded.")}
					</p>
					<Button
						className="mt-3"
						type="button"
						variant="outline"
						onClick={() => void directory.refetch()}
					>
						Try again
					</Button>
				</div>
			) : data && !data.ready ? (
				<p role="status" className="bg-muted text-muted-foreground rounded-lg border p-4 text-sm">
					Branch series need a database update. Existing invoice numbers stay on the head-office
					series until that update is applied.
				</p>
			) : (
				<BranchTable
					branches={branches}
					requests={data?.requests}
					series={series}
					digits={digits}
					canWrite={canWrite}
					approvalRequired={approvalRequired}
					onEditBranch={branchId => openEditor({ kind: "edit", branchId })}
					onManageSeries={(branchId, type) => openEditor({ kind: "series", branchId }, type)}
				/>
			)}

			<Dialog
				open={editor !== null}
				onOpenChange={open => {
					if (!open) closeEditor()
				}}
			>
				{editor ? (
					<DialogContent
						className="block gap-0 overflow-hidden p-0 sm:max-w-xl"
						showCloseButton={!saving}
					>
						<form
							className="flex max-h-[calc(100dvh-2rem)] flex-col"
							onSubmit={event => void save(event)}
						>
							<DialogHeader className="border-b px-5 py-4 pr-12">
								<DialogTitle className="text-lg font-semibold">{title}</DialogTitle>
								<DialogDescription>
									{isAdd
										? "Enter the branch’s registered details. You can set up invoice numbering after the branch is added."
										: `${code} · ${branch?.name ?? "Selected branch"}`}
								</DialogDescription>
							</DialogHeader>

							<div className="min-h-0 space-y-4 overflow-y-auto px-5 py-4">
								{!isAdd && !branch ? (
									<p role="alert" className="text-destructive text-sm">
										Registration for the selected branch could not be loaded.
									</p>
								) : isSeries ? (
									<fieldset disabled={saving} className="grid gap-4 sm:grid-cols-2">
										<div className="space-y-1.5 sm:col-span-2">
											<Label htmlFor="series-type">Invoice type</Label>
											<select
												id="series-type"
												className="border-input bg-background h-9 w-full rounded-md border px-2 text-sm"
												value={documentType}
												onChange={event => {
													setDocumentType(event.target.value as DocumentType)
													setNumbering({})
													setFormError(null)
												}}
											>
												{DOCUMENT_TYPES.map(option => (
													<option key={option.value} value={option.value}>
														{option.label}
													</option>
												))}
											</select>
										</div>
										<p className="text-muted-foreground text-sm sm:col-span-2">
											{code === "000"
												? "Head office continues its company invoice series."
												: readOnlySeries
													? currentSeries
														? "This series is registered to the selected branch."
														: "No series is configured for this invoice type."
													: `Enter this branch’s approved range. Each branch has its own numbers, so it can start at ${formatSerial(1, digits)}.`}
											{digits && !readOnlySeries ? (
												<span className="mt-1 block">
													{serialGuide(digits)} You can change the number of digits in Invoice
													Setup.
												</span>
											) : null}
										</p>
										<div className="space-y-1.5">
											<Label htmlFor="range-start">Starting number</Label>
											<Input
												id="range-start"
												readOnly={readOnlySeries || Boolean(hasUsedNumbers)}
												inputMode="numeric"
												value={startNo}
												onChange={event =>
													setNumbering({
														...numbering,
														startNo: typeSerial(startNo, event.target.value, digits),
													})
												}
											/>
											{digits && !readOnlySeries ? (
												<p className="text-muted-foreground text-xs tabular-nums">
													{serialCount(startNo, digits)}
												</p>
											) : null}
										</div>
										<div className="space-y-1.5">
											<Label htmlFor="range-end">Last allowed number</Label>
											<Input
												id="range-end"
												readOnly={readOnlySeries}
												inputMode="numeric"
												value={endNo}
												onChange={event =>
													setNumbering({
														...numbering,
														endNo: typeSerial(endNo, event.target.value, digits),
													})
												}
											/>
											{digits && !readOnlySeries ? (
												<p className="text-muted-foreground text-xs tabular-nums">
													{serialCount(endNo, digits)}
												</p>
											) : null}
										</div>
										<div className="space-y-1.5 sm:col-span-2">
											<Label htmlFor="ptu-no">PTU number (if applicable)</Label>
											<Input
												id="ptu-no"
												readOnly={readOnlySeries}
												value={numbering.ptuNo ?? currentSeries?.ptuNo ?? ""}
												onChange={event =>
													setNumbering({ ...numbering, ptuNo: event.target.value })
												}
											/>
										</div>
										{currentSeries ? (
											<p className="text-muted-foreground text-sm sm:col-span-2">
												{currentSeries.nextNo > currentSeries.endNo
													? "This range is exhausted."
													: `Next unused number: ${formatSerial(currentSeries.nextNo, digits)}`}
											</p>
										) : null}
									</fieldset>
								) : (
									<fieldset disabled={saving} className="grid gap-4 sm:grid-cols-2">
										<div className="space-y-1.5">
											<Label htmlFor="branch-code">Branch code</Label>
											<Input
												id="branch-code"
												inputMode="numeric"
												maxLength={3}
												value={code}
												readOnly={!isAdd || approvalRequired}
												onChange={event =>
													setRegistration({ ...registration, code: event.target.value })
												}
											/>
										</div>
										<div className="space-y-1.5">
											<Label htmlFor="tin-suffix">TIN branch suffix</Label>
											<Input
												id="tin-suffix"
												inputMode="numeric"
												maxLength={5}
												value={tinSuffix}
												onChange={event =>
													setRegistration({ ...registration, tinSuffix: event.target.value })
												}
											/>
										</div>
										<div className="space-y-1.5 sm:col-span-2">
											<Label htmlFor="branch-name">Branch name</Label>
											<Input
												id="branch-name"
												value={name}
												onChange={event =>
													setRegistration({ ...registration, name: event.target.value })
												}
											/>
										</div>
										<div className="space-y-1.5 sm:col-span-2">
											<Label htmlFor="branch-address">Registered address</Label>
											<Input
												id="branch-address"
												value={address}
												onChange={event =>
													setRegistration({ ...registration, address: event.target.value })
												}
											/>
										</div>
									</fieldset>
								)}
								{formError ? (
									<p role="alert" className="text-destructive text-sm">
										{formError}
									</p>
								) : null}
							</div>

							<DialogFooter>
								<Button type="button" variant="outline" disabled={saving} onClick={closeEditor}>
									{readOnlySeries ? "Close" : "Cancel"}
								</Button>
								{!readOnlySeries && (isAdd || branch) ? (
									<Button type="submit" disabled={saving}>
										{saving
											? "Saving…"
											: isSeries
												? "Save series"
												: isAdd
													? "Add branch"
													: "Save changes"}
									</Button>
								) : null}
							</DialogFooter>
						</form>
					</DialogContent>
				) : null}
			</Dialog>
		</main>
	)
}
