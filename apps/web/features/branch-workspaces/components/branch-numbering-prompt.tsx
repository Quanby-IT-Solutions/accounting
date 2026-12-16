"use client"

import { useState, type FormEvent } from "react"
import { usePathname } from "next/navigation"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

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
import {
	formatSerial,
	MAX_INVOICE_SERIAL,
	serialCount,
	serialError,
	serialGuide,
	typeSerial,
} from "@/features/sales-invoice-official-receipt/lib/invoice-numbering"

import { useOptionalBranchWorkspaces } from "./branch-workspaces-provider"

const INVOICE_TYPES = [
	{ value: "sales_invoice", label: "Sales invoice" },
	{ value: "service_invoice", label: "Service invoice" },
	{ value: "commercial_invoice", label: "Commercial invoice" },
] as const

type InvoiceType = (typeof INVOICE_TYPES)[number]["value"]

const NUMBERING_PAGES = ["/accounting/invoice-setup", "/accounting/receipt-template"]

function wasPostponed(key: string) {
	try {
		return sessionStorage.getItem(key) !== null
	} catch {
		return false
	}
}

/**
 * Each branch issues from its own registered range. When an administrator opens
 * a branch without one, this asks for it. Invoice Setup also shows the saved range.
 */
export function BranchNumberingPrompt() {
	const pathname = usePathname()
	const queryClient = useQueryClient()
	const workspace = useOptionalBranchWorkspaces()
	const branchId = workspace?.branchId ?? null
	const directory = useQuery({
		...orpc.einvoiceFunctional.branchDirectory.queryOptions(),
		enabled: branchId !== null && workspace?.isAdmin === true,
		retry: false,
	})
	const save = useMutation(orpc.einvoiceFunctional.saveBranchSeries.mutationOptions())
	const [requested, setRequested] = useState(false)
	const [postponed, setPostponed] = useState(false)
	const [selectedType, setSelectedType] = useState<InvoiceType | null>(null)
	const [typedStartNo, setStartNo] = useState<string | null>(null)
	const [endNo, setEndNo] = useState("")
	const [ptuNo, setPtuNo] = useState("")
	const [error, setError] = useState<string | null>(null)

	const data = directory.data
	const branch =
		data?.ready && data.canWrite && data.actorBranchId === branchId
			? data.branches.find(row => row.id === branchId)
			: undefined
	// The main branch uses the company range.
	if (!workspace || !data || !branch || branch.isHeadOffice) return null

	const series = data.series.flatMap(row => {
		const type = INVOICE_TYPES.find(option => option.value === row.documentType)
		return row.source === "branch" && row.branchCode === branch.code && type
			? [{ ...row, label: type.label }]
			: []
	})
	const missing = series.length === 0
	const storageKey = `qacctg:branch-numbering-later:${workspace.identity.userId}:${workspace.identity.companyId}:${branch.id}`
	const open = missing && (requested || (!postponed && !wasPostponed(storageKey)))
	const documentType = selectedType ?? data.newSeries?.documentType ?? "sales_invoice"
	const branchCode = branch.code
	const digits = data.invoiceNumberDigits
	const startNo = typedStartNo ?? formatSerial(1, digits)

	function close() {
		if (save.isPending) return
		try {
			sessionStorage.setItem(storageKey, "1")
		} catch {
			/* It asks again when the page reloads. */
		}
		setPostponed(true)
		setRequested(false)
	}

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		if (save.isPending) return
		setError(null)
		const lengthError = digits
			? (serialError("Starting number", startNo, digits) ??
				serialError("Last allowed number", endNo, digits))
			: null
		if (lengthError) {
			setError(lengthError)
			return
		}
		const start = Number(startNo)
		const end = Number(endNo)
		if (
			![startNo, endNo].every(value => /^\d+$/.test(value.trim())) ||
			![start, end].every(value => value >= 1 && value <= MAX_INVOICE_SERIAL)
		) {
			setError("Enter whole numbers from 1 to 999,999,999,999.")
			return
		}
		if (end < start) {
			setError("Last allowed number cannot be lower than the starting number.")
			return
		}
		try {
			await save.mutateAsync({
				branchCode,
				documentType,
				startNo: start,
				nextNo: start,
				endNo: end,
				ptuNo: ptuNo.trim() || undefined,
			})
		} catch (failure) {
			setError(getApiErrorMessage(failure, "Unable to save the invoice numbering."))
			// A lost reply may still have saved it.
			void directory.refetch()
			return
		}
		setRequested(false)
		await queryClient.invalidateQueries({
			queryKey: orpc.einvoiceFunctional.branchDirectory.key(),
		})
	}

	return (
		<>
			{NUMBERING_PAGES.includes(pathname) ? (
				<div className="mx-auto w-full max-w-7xl px-4 pt-6 sm:px-6">
					<section
						aria-labelledby="branch-numbering-title"
						className="bg-card flex flex-wrap items-center justify-between gap-4 rounded-lg border p-5"
					>
						<div className="min-w-0 space-y-2">
							<h2 id="branch-numbering-title" className="text-base font-medium">
								Invoice numbering for {branch.name}
							</h2>
							{missing ? (
								<p className="text-muted-foreground text-sm">
									This branch can’t issue invoices until its number range is set up.
								</p>
							) : (
								series.map(row => (
									<dl
										key={row.id}
										aria-label={row.label}
										className="flex flex-wrap gap-x-8 gap-y-2 text-sm"
									>
										{[
											["Invoice type", row.label],
											["Starting number", formatSerial(row.startNo, digits)],
											[
												"Next unused number",
												row.nextNo > row.endNo ? "None left" : formatSerial(row.nextNo, digits),
											],
											["Last allowed number", formatSerial(row.endNo, digits)],
										].map(([label, value]) => (
											<div key={label}>
												<dt className="text-muted-foreground text-xs">{label}</dt>
												<dd className="font-medium tabular-nums">{value}</dd>
											</div>
										))}
									</dl>
								))
							)}
						</div>
						{missing ? (
							<Button type="button" onClick={() => setRequested(true)}>
								Set up numbering
							</Button>
						) : (
							<LinkButton href="/settings/branches" variant="outline">
								Manage series
							</LinkButton>
						)}
					</section>
				</div>
			) : null}
			<Dialog
				open={open}
				onOpenChange={next => {
					if (!next) close()
				}}
			>
				<DialogContent
					className="block gap-0 overflow-hidden p-0 sm:max-w-xl"
					showCloseButton={!save.isPending}
				>
					<form
						className="flex max-h-[calc(100dvh-2rem)] flex-col"
						onSubmit={event => void submit(event)}
					>
						<DialogHeader className="border-b px-5 py-4 pr-12">
							<DialogTitle className="text-lg font-semibold">
								Set up invoice numbering for {branch.name}
							</DialogTitle>
							<DialogDescription>
								Each branch needs its own number range before it can issue invoices.
							</DialogDescription>
						</DialogHeader>
						<div className="min-h-0 space-y-4 overflow-y-auto px-5 py-4">
							{digits ? (
								<p className="text-muted-foreground text-sm">
									{serialGuide(digits)} You can change the number of digits in Invoice Setup.
								</p>
							) : null}
							<fieldset disabled={save.isPending} className="grid gap-4 sm:grid-cols-2">
								<legend className="sr-only">Branch invoice numbering</legend>
								<div className="space-y-1.5">
									<Label htmlFor="branch-numbering-type">Invoice type</Label>
									<select
										id="branch-numbering-type"
										className="border-input bg-background h-9 w-full rounded-md border px-2 text-sm"
										value={documentType}
										onChange={event => setSelectedType(event.target.value as InvoiceType)}
									>
										{INVOICE_TYPES.map(option => (
											<option key={option.value} value={option.value}>
												{option.label}
											</option>
										))}
									</select>
								</div>
								<div className="space-y-1.5">
									<Label htmlFor="branch-numbering-ptu">PTU number (if applicable)</Label>
									<Input
										id="branch-numbering-ptu"
										value={ptuNo}
										onChange={event => setPtuNo(event.target.value)}
									/>
								</div>
								<div className="space-y-1.5">
									<Label htmlFor="branch-numbering-start">Starting number</Label>
									<Input
										id="branch-numbering-start"
										inputMode="numeric"
										aria-describedby="branch-numbering-start-help"
										value={startNo}
										onChange={event => setStartNo(typeSerial(startNo, event.target.value, digits))}
									/>
									<p id="branch-numbering-start-help" className="text-muted-foreground text-xs">
										Each branch has its own numbers, so this can start at {formatSerial(1, digits)}.
										{digits ? (
											<span className="text-foreground block tabular-nums">
												{serialCount(startNo, digits)}
											</span>
										) : null}
									</p>
								</div>
								<div className="space-y-1.5">
									<Label htmlFor="branch-numbering-end">Last allowed number</Label>
									<Input
										id="branch-numbering-end"
										inputMode="numeric"
										aria-describedby="branch-numbering-end-help"
										value={endNo}
										onChange={event => setEndNo(typeSerial(endNo, event.target.value, digits))}
									/>
									<p id="branch-numbering-end-help" className="text-muted-foreground text-xs">
										The end of the range, not the last invoice issued.
										{digits ? (
											<span className="text-foreground block tabular-nums">
												{serialCount(endNo, digits)}
											</span>
										) : null}
									</p>
								</div>
							</fieldset>
							{error ? (
								<p role="alert" className="text-destructive text-sm">
									{error}
								</p>
							) : null}
						</div>
						<DialogFooter>
							<Button type="button" variant="outline" disabled={save.isPending} onClick={close}>
								Set up later
							</Button>
							<Button type="submit" disabled={save.isPending}>
								{save.isPending ? "Saving…" : "Save numbering"}
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>
		</>
	)
}
