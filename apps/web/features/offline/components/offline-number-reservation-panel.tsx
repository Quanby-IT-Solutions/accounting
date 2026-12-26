"use client"

import { useRef, useState, useSyncExternalStore } from "react"
import { File01Icon, Location01Icon, Search01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { onlineManager, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/core/components/ui/alert-dialog"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { authClient } from "@/services/better-auth/auth-client"
import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"
import { useOptionalBranchWorkspaces } from "@/features/branch-workspaces/components/branch-workspaces-provider"

import { loadOrCreateReservationIntent } from "../lib/number-reservation-intent"

type Input = V1Inputs["einvoiceFunctional"]["reserveOfflineNumbers"]
type Reservation = V1Outputs["einvoiceFunctional"]["reserveOfflineNumbers"]
type DocumentType = NonNullable<Input["documentType"]>

const documentLabels: Record<DocumentType, string> = {
	sales_invoice: "Sales invoice",
	service_invoice: "Service invoice",
	commercial_invoice: "Commercial invoice",
}
const devicePattern = /^[A-Za-z0-9_-]{4,64}$/
const subscribeOnline = (listener: () => void) => onlineManager.subscribe(listener)
const isOnline = () => onlineManager.isOnline()

function range(block: Reservation) {
	return `${block.numbers.at(0)?.invoiceNo ?? block.startNo}–${block.numbers.at(-1)?.invoiceNo ?? block.endNo}`
}

export function OfflineNumberReservationPanel() {
	const workspace = useOptionalBranchWorkspaces()
	const { data: session, isPending: checkingSession } = authClient.useSession()
	const online = useSyncExternalStore(subscribeOnline, isOnline, () => false)
	const queryClient = useQueryClient()
	const [deviceField, setDeviceField] = useState("")
	const [deviceId, setDeviceId] = useState("")
	const [documentType, setDocumentType] = useState<DocumentType>("sales_invoice")
	const [confirm, setConfirm] = useState(false)
	const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null)
	const submitting = useRef(false)
	const user = session?.user
	const branchId = workspace?.branchId ?? null
	const branchName =
		branchId === null
			? "All branches"
			: (workspace?.branches.find(branch => branch.id === branchId)?.name ?? `Branch ${branchId}`)
	const authorized = Boolean(
		workspace?.isAdmin &&
		!workspace.isSwitching &&
		!workspace.isLoading &&
		!workspace.isStale &&
		!checkingSession &&
		user?.id === workspace.identity.userId
	)
	const ready = authorized && online
	const writable = Boolean(
		user &&
		!("isReadOnlyWorkspace" in user && user.isReadOnlyWorkspace === true) &&
		!("workspaceRole" in user && user.workspaceRole === "viewer")
	)
	const selectedDevice = Boolean(deviceId && deviceId === deviceField.trim())
	const availability = useQuery({
		...orpc.einvoiceFunctional.offlineNumberReservations.queryOptions({
			input: { deviceId: "reservation-availability" },
		}),
		enabled: ready && !deviceId,
		retry: false,
	})
	const queryOptions = orpc.einvoiceFunctional.offlineNumberReservations.queryOptions({
		input: { deviceId },
	})
	const list = useQuery({
		...queryOptions,
		enabled: ready && availability.isSuccess && selectedDevice,
		retry: false,
	})
	const reserve = useMutation({
		mutationFn: (input: Input) =>
			orpc.einvoiceFunctional.reserveOfflineNumbers.call(input, {
				context: { idempotencyKey: input.requestId },
			}),
		networkMode: "always",
		retry: false,
	})
	const hasUnusedNumbers = list.data?.some(
		block => block.documentType === documentType && block.unused > 0
	)
	const canReserve = Boolean(
		ready &&
		writable &&
		branchId !== null &&
		selectedDevice &&
		list.isSuccess &&
		!list.isFetching &&
		!reserve.isPending &&
		!hasUnusedNumbers
	)

	async function reserveBlock() {
		if (!workspace || !canReserve || submitting.current || !navigator.onLine) return
		submitting.current = true
		setConfirm(false)
		setFeedback(null)
		try {
			const requestId = loadOrCreateReservationIntent(
				window.localStorage,
				workspace.scopeKey,
				deviceId,
				documentType,
				list.data ?? [],
				() => crypto.randomUUID()
			)
			const block = await reserve.mutateAsync({ requestId, deviceId, documentType })
			queryClient.setQueryData<Reservation[]>(queryOptions.queryKey, (current = []) => [
				...current.filter(row => row.id !== block.id),
				block,
			])
			setFeedback({ text: `Reserved ${range(block)} for this device.` })
		} catch (error) {
			setFeedback({
				error: true,
				text: getApiErrorMessage(
					error,
					"The reservation could not be confirmed. Load the device reservations before retrying."
				),
			})
		} finally {
			submitting.current = false
		}
	}

	// The availability request verifies that the server's optional reservation policy is active.
	if (!authorized || !availability.isSuccess) return null
	return (
		<section
			className="bg-card min-w-0 overflow-hidden rounded-xl border"
			aria-labelledby="number-reservations-title"
		>
			<header className="flex flex-wrap items-start justify-between gap-3 border-b p-4 sm:p-5">
				<div className="flex min-w-0 items-start gap-3">
					<div className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
						<HugeiconsIcon icon={File01Icon} className="size-5" aria-hidden="true" />
					</div>
					<div className="min-w-0 space-y-1">
						<h2 id="number-reservations-title" className="text-lg font-semibold tracking-tight">
							Offline number reservations
						</h2>
						<p className="text-muted-foreground text-sm">
							Set aside 20 official numbers at a time for an issuing device in one branch.
						</p>
					</div>
				</div>
				<Badge variant="outline" className="h-7 max-w-full px-3">
					<HugeiconsIcon icon={Location01Icon} data-icon="inline-start" aria-hidden="true" />
					<span className="truncate">{branchName}</span>
				</Badge>
			</header>
			<div className="grid min-w-0 lg:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)]">
				<div className="space-y-4 p-4 sm:p-5">
					{branchId === null ? (
						<p className="bg-muted text-muted-foreground rounded-lg px-3 py-2 text-sm">
							Select a branch workspace to reserve numbers.
						</p>
					) : null}
					{!online ? (
						<p
							role="status"
							className="bg-muted text-muted-foreground rounded-lg px-3 py-2 text-sm"
						>
							Connect to the internet to review or reserve numbers.
						</p>
					) : null}
					<form
						className="space-y-3"
						onSubmit={event => {
							event.preventDefault()
							const next = deviceField.trim()
							if (!ready || !devicePattern.test(next)) return
							setFeedback(null)
							if (next === deviceId) void list.refetch()
							else setDeviceId(next)
						}}
					>
						<div className="space-y-2">
							<label htmlFor="reservation-device-id" className="block text-sm font-medium">
								Issuing device ID
							</label>
							<Input
								id="reservation-device-id"
								value={deviceField}
								onChange={event => setDeviceField(event.target.value)}
								placeholder="e.g. pos-counter-01"
								aria-describedby="reservation-device-help"
								required
								maxLength={64}
								pattern="[A-Za-z0-9_\-]{4,64}"
								autoComplete="off"
								disabled={!online || reserve.isPending}
							/>
							<p id="reservation-device-help" className="text-muted-foreground text-xs">
								Use the device ID and account that will issue the invoices.
							</p>
						</div>
						<Button
							type="submit"
							variant="outline"
							className="w-full"
							disabled={
								!online ||
								!devicePattern.test(deviceField.trim()) ||
								list.isFetching ||
								reserve.isPending
							}
						>
							<HugeiconsIcon icon={Search01Icon} data-icon="inline-start" aria-hidden="true" />
							{list.isFetching ? "Loading reservations…" : "Load reservations"}
						</Button>
					</form>
					{online && selectedDevice && writable && branchId !== null && list.isSuccess ? (
						<div className="space-y-3 border-t pt-4">
							<label className="block space-y-2 text-sm font-medium">
								<span className="block">Document type</span>
								<select
									className="border-input bg-background h-9 w-full rounded-md border px-3"
									value={documentType}
									onChange={event => setDocumentType(event.target.value as DocumentType)}
									disabled={reserve.isPending}
								>
									{Object.entries(documentLabels).map(([value, label]) => (
										<option key={value} value={value}>
											{label}
										</option>
									))}
								</select>
							</label>
							<Button
								type="button"
								className="w-full"
								disabled={!canReserve}
								onClick={() => setConfirm(true)}
							>
								{reserve.isPending ? "Reserving numbers…" : "Reserve 20 numbers"}
							</Button>
							{hasUnusedNumbers ? (
								<p className="text-muted-foreground text-xs">
									This device still has unused numbers for this document type.
								</p>
							) : null}
						</div>
					) : null}
				</div>
				<div className="bg-muted/35 min-w-0 space-y-3 border-t p-4 sm:p-5 lg:border-t-0 lg:border-l">
					<div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
						<h3 className="text-sm font-semibold">Device reservations</h3>
						{online && selectedDevice ? (
							<span className="text-muted-foreground font-mono text-xs break-all">{deviceId}</span>
						) : null}
					</div>
					{online && selectedDevice && list.isSuccess && list.data.length > 0 ? (
						<ul className="space-y-3">
							{list.data.map(block => (
								<li
									key={block.id}
									className="bg-card min-w-0 space-y-3 rounded-lg border p-3 sm:p-4"
								>
									<div className="flex flex-wrap items-center justify-between gap-2">
										<div className="min-w-0">
											<p className="text-sm font-semibold">
												{documentLabels[block.documentType as DocumentType] ?? block.documentType}
											</p>
											<p className="text-muted-foreground text-xs">
												{workspace?.branches.find(branch => branch.id === block.branchId)?.name ??
													block.branchCode}
											</p>
										</div>
										<Badge
											variant={block.unused > 0 ? "secondary" : "outline"}
											className="tabular-nums"
										>
											{block.unused} of {block.size} unused
										</Badge>
									</div>
									<div className="bg-muted rounded-md px-3 py-2">
										<p className="text-muted-foreground text-xs">Reserved range</p>
										<p className="font-mono text-sm font-medium break-all tabular-nums">
											{range(block)}
										</p>
									</div>
									<div aria-hidden="true" className="bg-muted h-1.5 overflow-hidden rounded-full">
										<div
											className="bg-primary h-full rounded-full"
											style={{ width: `${(block.unused / block.size) * 100}%` }}
										/>
									</div>
								</li>
							))}
						</ul>
					) : (
						<div className="bg-card/75 flex min-h-32 items-center justify-center rounded-lg border border-dashed px-4 py-6 text-center">
							{selectedDevice && online && list.isError ? (
								<p role="alert" className="text-destructive text-sm">
									{getApiErrorMessage(list.error, "Could not load device reservations.")}
								</p>
							) : (
								<p role="status" className="text-muted-foreground max-w-sm text-sm">
									{!online
										? "Reconnect to check the device’s reserved numbers."
										: !selectedDevice
											? "Enter an issuing device ID to check its reserved ranges and unused numbers."
											: list.isFetching
												? "Checking reservations for this device…"
												: "No reservations for this device in the current workspace."}
								</p>
							)}
						</div>
					)}
					{online && selectedDevice && feedback ? (
						<p
							role={feedback.error ? "alert" : "status"}
							className={feedback.error ? "text-destructive text-sm" : "text-sm font-medium"}
						>
							{feedback.text}
						</p>
					) : null}
				</div>
				<AlertDialog open={confirm} onOpenChange={setConfirm}>
					<AlertDialogContent>
						<AlertDialogHeader>
							<AlertDialogTitle>Reserve 20 official numbers?</AlertDialogTitle>
							<AlertDialogDescription>
								These {documentLabels[documentType].toLowerCase()} numbers will be set aside for
								device {deviceId} in {branchName}. Online postings skip reserved numbers.
							</AlertDialogDescription>
						</AlertDialogHeader>
						<AlertDialogFooter>
							<AlertDialogCancel>Cancel</AlertDialogCancel>
							<AlertDialogAction
								type="button"
								disabled={!canReserve}
								onClick={() => void reserveBlock()}
							>
								Reserve numbers
							</AlertDialogAction>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
			</div>
		</section>
	)
}
