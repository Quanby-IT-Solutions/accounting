"use client"

import { useEffect, useRef, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import {
	DOWNTIME_INVOICE_REPORT_NAME,
	philippineDay,
} from "@repo/contracts/downtime-invoice-report"

import { DataTableSkeleton } from "@/core/components/data-table/data-table-skeleton"
import { PsmsModulePage } from "@/core/components/psms-module-page"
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
import { Skeleton } from "@/core/components/ui/skeleton"
import {
	Table,
	TableBody,
	TableCell,
	TableFooter,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import { orpc } from "@/services/orpc/client"
import type { V1Inputs } from "@/services/orpc/contract-types"
import { FinanceSummaryStrip } from "@/features/accounting-fmis/components/finance-summary-strip"
import { SourceDocumentToolbar } from "@/features/accounting-fmis/components/source-document-toolbar"

function today() {
	return philippineDay(new Date().toISOString())
}

function money(value: string | number) {
	return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(
		Number(value) || 0
	)
}

function when(value: string | null) {
	if (!value) return "—"
	if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return `${value} (time not recorded)`
	const date = new Date(value)
	if (!Number.isFinite(date.getTime())) return value
	return new Intl.DateTimeFormat("en-PH", {
		timeZone: "Asia/Manila",
		dateStyle: "medium",
		timeStyle: "medium",
	}).format(date)
}

type PaperCopySource = { source: string; paperRecordId?: number | null; provisionalNumber: string }
function paperCopyPath(row: PaperCopySource) {
	return row.source === "paper" &&
		typeof row.paperRecordId === "number" &&
		Number.isSafeInteger(row.paperRecordId) &&
		row.paperRecordId > 0
		? `/api/v1/einvoice/downtime-paper-invoices/${row.paperRecordId}/copy`
		: null
}

export default function DowntimeInvoicesReportPage() {
	const queryClient = useQueryClient()
	const { data: session, isPending: sessionPending } = authClient.useSession()
	const user = session?.user
	const companyId =
		user && "companyId" in user && typeof user.companyId === "string" ? user.companyId : ""
	const userId = user?.id ?? ""
	const copyScope = JSON.stringify({ companyId, userId })
	const currentCopyScope = useRef(copyScope)
	currentCopyScope.current = copyScope
	const role = extractAppRoleOrDefault(user)
	const readOnly =
		!user ||
		!("companyId" in user && user.companyId) ||
		("isReadOnlyWorkspace" in user && user.isReadOnlyWorkspace === true) ||
		("workspaceRole" in user && user.workspaceRole === "viewer") ||
		!(role === "accountant" || ("isAdmin" in user && user.isAdmin === true))
	const [online, setOnline] = useState(true)
	const [saving, setSaving] = useState(false)
	const savingRef = useRef(false)
	const [paperCopy, setPaperCopy] = useState<{
		scope: string
		reference: string
		url: string
		copied: boolean
		sourceDate?: string
	} | null>(null)
	const [copying, setCopying] = useState(false)
	const copyRequest = useRef<object | null>(null)
	const [copyError, setCopyError] = useState<string | null>(null)
	const [submitted, setSubmitted] = useState<
		V1Inputs["einvoiceFunctional"]["recordDowntimePaperInvoice"] | null
	>(null)
	useEffect(() => {
		const update = () => {
			setOnline(navigator.onLine)
			if (!navigator.onLine) {
				copyRequest.current = null
				setCopying(false)
				setPaperCopy(null)
			}
		}
		update()
		window.addEventListener("online", update)
		window.addEventListener("offline", update)
		return () => {
			window.removeEventListener("online", update)
			window.removeEventListener("offline", update)
		}
	}, [])
	useEffect(() => {
		copyRequest.current = null
		setPaperCopy(null)
		setCopying(false)
		setCopyError(null)
		return () => {
			copyRequest.current = null
		}
	}, [copyScope])
	const [from, setFrom] = useState(`${today().slice(0, 8)}01`)
	const [to, setTo] = useState(today())
	const [deviceOrUser, setDeviceOrUser] = useState("")
	const [period, setPeriod] = useState({ from, to, deviceOrUser: "" })
	const [open, setOpen] = useState(false)
	const [formError, setFormError] = useState<string | null>(null)
	const [exportError, setExportError] = useState<string | null>(null)
	const [booklet, setBooklet] = useState("")
	const [issuedDate, setIssuedDate] = useState("")
	const [deviceId, setDeviceId] = useState("")
	const [customerName, setCustomerName] = useState("")
	const [customerTin, setCustomerTin] = useState("")
	const [details, setDetails] = useState("")
	const [vatable, setVatable] = useState("0.00")
	const [vat, setVat] = useState("0.00")
	const [exempt, setExempt] = useState("0.00")
	const [zeroRated, setZeroRated] = useState("0.00")
	const [total, setTotal] = useState("")
	const reportOptions = orpc.einvoiceFunctional.downtimeInvoices.queryOptions({
		input: {
			from: period.from,
			to: period.to,
			deviceOrUser: period.deviceOrUser || undefined,
		},
	})
	const report = useQuery({
		...reportOptions,
		queryKey: [...reportOptions.queryKey, { companyId, userId }],
	})
	const record = useMutation({
		...orpc.einvoiceFunctional.recordDowntimePaperInvoice.mutationOptions(),
		retry: false,
		networkMode: "always",
	})
	const writeBlocked = sessionPending || readOnly || !online || saving || record.isPending
	const rows = report.data?.rows ?? []
	const totals = report.data?.totals
	const canViewCopies = Boolean(
		companyId &&
		userId &&
		!sessionPending &&
		online &&
		typeof navigator !== "undefined" &&
		navigator.onLine
	)

	async function copyPaperLink(row: PaperCopySource) {
		if (copyRequest.current) return
		if (currentCopyScope.current !== copyScope) {
			setCopyError("The active company changed. Refresh the paper register before copying a link.")
			return
		}
		const path = paperCopyPath(row)
		if (!path) return
		if (!canViewCopies || !navigator.onLine) {
			setCopyError("Connect and sign in to use an authenticated paper source copy.")
			return
		}
		const request = {}
		copyRequest.current = request
		setCopying(true)
		setCopyError(null)
		const selected = {
			scope: copyScope,
			reference: row.provisionalNumber,
			url: `${window.location.origin}${path}`,
			copied: false,
		}
		setPaperCopy(selected)
		try {
			await navigator.clipboard.writeText(selected.url)
			if (
				copyRequest.current === request &&
				currentCopyScope.current === copyScope &&
				navigator.onLine
			)
				setPaperCopy({ ...selected, copied: true })
		} catch {
			if (
				copyRequest.current === request &&
				currentCopyScope.current === copyScope &&
				navigator.onLine
			)
				setCopyError(
					"Clipboard access was unavailable. Select and copy the authenticated link below."
				)
		} finally {
			if (copyRequest.current === request) {
				copyRequest.current = null
				setCopying(false)
			}
		}
	}

	async function download(format: "csv" | "pdf") {
		setExportError(null)
		try {
			const file = await queryClient.fetchQuery(
				orpc.einvoiceFunctional.downtimeInvoiceExport.queryOptions({
					input: {
						from: period.from,
						to: period.to,
						deviceOrUser: period.deviceOrUser || undefined,
						format,
					},
				})
			)
			const bytes = Uint8Array.from(atob(file.bodyBase64), char => char.charCodeAt(0))
			const url = URL.createObjectURL(new Blob([bytes], { type: file.contentType }))
			const anchor = document.createElement("a")
			anchor.href = url
			anchor.download = file.filename
			anchor.click()
			URL.revokeObjectURL(url)
		} catch (error) {
			setExportError(error instanceof Error ? error.message : "The report was not exported.")
		}
	}

	async function savePaper(event: React.FormEvent) {
		event.preventDefault()
		if (savingRef.current) return
		setFormError(null)
		if (sessionPending || readOnly) {
			setFormError("Write access is required to record paper invoice evidence.")
			return
		}
		if (!online || !navigator.onLine) {
			setFormError(
				"Connect to the internet to record paper evidence. Paper records are never queued offline."
			)
			return
		}
		const issued = new Date(`${issuedDate}T00:00:00.000Z`)
		if (
			!/^\d{4}-\d{2}-\d{2}$/.test(issuedDate) ||
			!Number.isFinite(issued.getTime()) ||
			issued.toISOString().slice(0, 10) !== issuedDate
		) {
			setFormError(
				"Enter the original date printed on the paper invoice. Do not substitute today's date."
			)
			return
		}
		if (!booklet.trim()) {
			setFormError("Enter the original paper booklet serial.")
			return
		}
		savingRef.current = true
		setSaving(true)
		try {
			const payload = submitted ?? {
				bookletSerial: booklet.trim(),
				issuedDate,
				deviceId: deviceId.trim() || undefined,
				customerName: customerName.trim() || undefined,
				customerTin: customerTin.trim() || undefined,
				details: details.trim() || undefined,
				vatable,
				vat,
				exempt,
				zeroRated,
				total: total.trim() || undefined,
			}
			setSubmitted(payload)
			const saved = await record.mutateAsync(payload)
			const copyPath = paperCopyPath({
				source: "paper",
				paperRecordId: saved.id,
				provisionalNumber: payload.bookletSerial,
			})
			if (copyPath && currentCopyScope.current === copyScope) {
				copyRequest.current = null
				setCopying(false)
				setCopyError(null)
				setPaperCopy({
					scope: copyScope,
					reference: payload.bookletSerial,
					url: `${window.location.origin}${copyPath}`,
					copied: false,
					sourceDate: payload.issuedDate,
				})
			}
			setOpen(false)
			setBooklet("")
			setIssuedDate("")
			setCustomerName("")
			setCustomerTin("")
			setDetails("")
			setVatable("0.00")
			setVat("0.00")
			setExempt("0.00")
			setZeroRated("0.00")
			setTotal("")
			setSubmitted(null)
		} catch (error) {
			setFormError(
				`${getApiErrorMessage(error, "The paper record outcome could not be confirmed.")} Refresh the register before retrying this same serial and details.`
			)
		} finally {
			await report.refetch().catch(() => undefined)
			savingRef.current = false
			setSaving(false)
		}
	}

	return (
		<PsmsModulePage
			title={DOWNTIME_INVOICE_REPORT_NAME}
			description="Review invoices captured offline and report-only evidence of paper invoices issued during downtime. Recording paper evidence does not issue an electronic invoice, post a journal or record a payment."
			headerChildren={
				<div className="flex flex-wrap gap-2">
					<Button
						type="button"
						variant="outline"
						disabled={writeBlocked}
						onClick={() => setOpen(true)}
					>
						{submitted ? "Review submitted paper record" : "Record paper evidence"}
					</Button>
					<Button type="button" variant="outline" onClick={() => void download("csv")}>
						CSV
					</Button>
					<Button type="button" variant="outline" onClick={() => void download("pdf")}>
						PDF
					</Button>
				</div>
			}
		>
			<p className="text-muted-foreground mb-3 text-sm">
				The paper original remains authoritative. Eligible paper-register records offer an
				authenticated PDF generated from saved source facts, not an original scan, a new invoice or
				a new accounting posting. A recipient must sign in with access to the source record.
			</p>
			{readOnly && !sessionPending ? (
				<p className="text-muted-foreground mb-3 text-sm">
					Read-only access. Paper history and report exports remain available.
				</p>
			) : null}
			{!online ? (
				<p className="text-muted-foreground mb-3 text-sm">
					Paper evidence can be recorded only while connected. It is never queued offline.
				</p>
			) : null}
			<FinanceSummaryStrip
				items={[
					{ label: "Invoices", value: totals?.count ?? 0 },
					{ label: "VATable", value: money(totals?.vatable ?? 0) },
					{ label: "VAT", value: money(totals?.vat ?? 0) },
					{ label: "Total", value: money(totals?.total ?? 0) },
				].map(item =>
					report.isLoading ? { ...item, value: <Skeleton className="h-6 w-24" /> } : item
				)}
			/>
			<form
				className="mb-4"
				onSubmit={event => {
					event.preventDefault()
					setPeriod({ from, to, deviceOrUser: deviceOrUser.trim() })
				}}
			>
				<SourceDocumentToolbar
					id="downtime-search"
					search={deviceOrUser}
					onSearchChange={setDeviceOrUser}
					placeholder="Device ID or user"
					countLabel={report.data ? `${rows.length} in ${period.from} to ${period.to}` : undefined}
					onReset={() => {
						const start = `${today().slice(0, 8)}01`
						setFrom(start)
						setTo(today())
						setDeviceOrUser("")
						setPeriod({ from: start, to: today(), deviceOrUser: "" })
					}}
				>
					<div className="space-y-1.5">
						<Label htmlFor="downtime-from">From</Label>
						<Input
							id="downtime-from"
							type="date"
							value={from}
							onChange={event => setFrom(event.target.value)}
						/>
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="downtime-to">To</Label>
						<Input
							id="downtime-to"
							type="date"
							value={to}
							onChange={event => setTo(event.target.value)}
						/>
					</div>
					<div className="flex items-end">
						<Button type="submit">Apply</Button>
					</div>
				</SourceDocumentToolbar>
			</form>
			{exportError ? (
				<p role="alert" className="text-destructive mb-3 text-sm">
					{exportError}
				</p>
			) : null}
			{copyError ? (
				<p role="alert" className="text-destructive mb-3 text-sm">
					{copyError}
				</p>
			) : null}
			{paperCopy && paperCopy.scope === copyScope && canViewCopies ? (
				<section className="mb-4 space-y-2 rounded-md border p-3" data-testid="paper-copy-link">
					<p className="text-sm font-medium">Paper source copy: {paperCopy.reference}</p>
					{paperCopy.sourceDate ? (
						<p className="text-muted-foreground text-xs">
							Paper evidence was recorded with original date {paperCopy.sourceDate}. Use that date
							in the register filters to find its row, or view the authenticated non-posting copy
							here.
						</p>
					) : null}
					<a
						className="block text-sm underline"
						href={paperCopy.url}
						target="_blank"
						rel="noopener noreferrer"
						onClick={event => {
							if (!navigator.onLine) {
								event.preventDefault()
								setCopyError("Connect to view the authenticated paper source copy.")
							}
						}}
					>
						View non-posting copy
					</a>
					<p role="status" className="text-muted-foreground text-xs">
						{copying
							? "Copying the selected record's authenticated link…"
							: paperCopy.copied
								? "Authenticated link copied. The recipient must sign in and have access to this paper record."
								: "Select the link below to copy it manually. Authentication and source-record access are required."}
					</p>
					<Label htmlFor="paper-copy-url">Authenticated non-posting copy link</Label>
					<Input
						id="paper-copy-url"
						value={paperCopy.url}
						readOnly
						onFocus={event => event.target.select()}
					/>
					<Button
						type="button"
						size="sm"
						variant="ghost"
						disabled={copying}
						onClick={() => {
							setPaperCopy(null)
							setCopyError(null)
						}}
					>
						Close copy link
					</Button>
				</section>
			) : null}
			{report.isError ? (
				<p role="alert" className="text-destructive text-sm">
					The downtime report could not be loaded.
				</p>
			) : report.isLoading ? (
				<DataTableSkeleton columnCount={16} showPagination={false} />
			) : (
				<div className="overflow-x-auto">
					<Table className="min-w-[90rem]">
						<TableHeader>
							<TableRow>
								{[
									"Local draft / paper reference",
									"Server invoice number",
									"Original date / capture time",
									"Sync date/time",
									"Device ID",
									"Issued by",
									"Customer",
									"TIN",
									"VATable",
									"VAT",
									"Exempt",
									"Zero-rated",
									"Total",
									"Status",
									"Adjustment notice SN",
									"Paper source copy",
								].map(heading => (
									<TableHead key={heading}>{heading}</TableHead>
								))}
							</TableRow>
						</TableHeader>
						<TableBody>
							{rows.length === 0 ? (
								<TableRow>
									<TableCell colSpan={16}>No downtime invoices match these filters.</TableCell>
								</TableRow>
							) : (
								rows.map(row => (
									<TableRow key={row.id} data-testid={`downtime-row-${row.id}`}>
										<TableCell>
											{row.provisionalNumber}
											<span className="text-muted-foreground block text-xs">
												{row.source === "paper" ? "Paper evidence" : "Captured offline"}
											</span>
										</TableCell>
										<TableCell>{row.finalNumber || "—"}</TableCell>
										<TableCell>{when(row.offlineCreatedAt)}</TableCell>
										<TableCell>{when(row.syncedAt)}</TableCell>
										<TableCell>{row.deviceId || "—"}</TableCell>
										<TableCell>{row.issuedBy || "—"}</TableCell>
										<TableCell>{row.customerName || "—"}</TableCell>
										<TableCell>{row.customerTin || "—"}</TableCell>
										<TableCell>{money(row.vatable)}</TableCell>
										<TableCell>{money(row.vat)}</TableCell>
										<TableCell>{money(row.exempt)}</TableCell>
										<TableCell>{money(row.zeroRated)}</TableCell>
										<TableCell>{money(row.total)}</TableCell>
										<TableCell>{row.status}</TableCell>
										<TableCell>{row.noticeNumber || "—"}</TableCell>
										<TableCell>
											{paperCopyPath(row) ? (
												<div className="space-y-2">
													{canViewCopies ? (
														<a
															className="block text-sm whitespace-nowrap underline"
															href={paperCopyPath(row)!}
															target="_blank"
															rel="noopener noreferrer"
															onClick={event => {
																if (currentCopyScope.current !== copyScope) {
																	event.preventDefault()
																	setCopyError(
																		"The active company changed. Refresh the paper register before opening a copy."
																	)
																	return
																}
																if (!navigator.onLine) {
																	event.preventDefault()
																	setCopyError(
																		"Connect to view the authenticated paper source copy."
																	)
																}
															}}
														>
															View non-posting copy
														</a>
													) : (
														<span className="text-muted-foreground text-xs">
															Connect and sign in to view the copy.
														</span>
													)}
													<Button
														type="button"
														size="sm"
														variant="outline"
														disabled={!canViewCopies || copying}
														data-testid={`paper-copy-button-${row.id}`}
														onClick={() => void copyPaperLink(row)}
													>
														Copy authenticated link
													</Button>
												</div>
											) : (
												<span className="text-muted-foreground text-xs">
													No paper-register copy for this record.
												</span>
											)}
										</TableCell>
									</TableRow>
								))
							)}
						</TableBody>
						{totals ? (
							<TableFooter>
								<TableRow>
									<TableCell>Totals</TableCell>
									<TableCell colSpan={7}>{totals.count} invoices</TableCell>
									<TableCell>{money(totals.vatable)}</TableCell>
									<TableCell>{money(totals.vat)}</TableCell>
									<TableCell>{money(totals.exempt)}</TableCell>
									<TableCell>{money(totals.zeroRated)}</TableCell>
									<TableCell>{money(totals.total)}</TableCell>
									<TableCell colSpan={3}></TableCell>
								</TableRow>
							</TableFooter>
						) : null}
					</Table>
				</div>
			)}
			<Dialog open={open} onOpenChange={next => !saving && setOpen(next)}>
				<DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
					<DialogHeader>
						<DialogTitle>Record paper invoice evidence</DialogTitle>
						<DialogDescription>
							Copy the serial, original date and amounts from an invoice already issued on paper.
							This is report-only evidence: no new electronic number, journal or payment is created.
							The paper original remains authoritative. Its saved source facts may be viewed as an
							authenticated non-posting PDF copy. Financial replacement and new electronic issuance
							remain gated.
						</DialogDescription>
					</DialogHeader>
					<form
						className="grid gap-3"
						data-testid="paper-evidence-form"
						onSubmit={event => void savePaper(event)}
					>
						{submitted ? (
							<p className="rounded-md border p-3 text-xs">
								The submitted serial and details are preserved. Refresh the register before retrying
								this same record. A changed serial is a different paper record.
							</p>
						) : null}
						<fieldset className="contents" disabled={writeBlocked || Boolean(submitted)}>
							<div className="space-y-1.5">
								<Label htmlFor="booklet-sn">Booklet serial number</Label>
								<Input
									id="booklet-sn"
									value={booklet}
									onChange={event => setBooklet(event.target.value)}
									required
								/>
							</div>
							<div className="space-y-1.5">
								<Label htmlFor="paper-issued">Original paper invoice date</Label>
								<Input
									id="paper-issued"
									type="date"
									value={issuedDate}
									onChange={event => setIssuedDate(event.target.value)}
									required
								/>
								<p className="text-muted-foreground text-xs">
									Enter the date printed on the original paper invoice. No time is inferred or
									recorded by this form.
								</p>
							</div>
							<div className="space-y-1.5">
								<Label htmlFor="paper-device">Device ID</Label>
								<Input
									id="paper-device"
									value={deviceId}
									onChange={event => setDeviceId(event.target.value)}
								/>
							</div>
							<div className="grid gap-3 sm:grid-cols-2">
								<div className="space-y-1.5">
									<Label htmlFor="paper-customer">Customer</Label>
									<Input
										id="paper-customer"
										value={customerName}
										onChange={event => setCustomerName(event.target.value)}
									/>
								</div>
								<div className="space-y-1.5">
									<Label htmlFor="paper-tin">TIN</Label>
									<Input
										id="paper-tin"
										value={customerTin}
										onChange={event => setCustomerTin(event.target.value)}
									/>
								</div>
							</div>
							<div className="grid gap-3 sm:grid-cols-2">
								<div className="space-y-1.5">
									<Label htmlFor="paper-vatable">VATable</Label>
									<Input
										id="paper-vatable"
										value={vatable}
										onChange={event => setVatable(event.target.value)}
									/>
								</div>
								<div className="space-y-1.5">
									<Label htmlFor="paper-vat">VAT</Label>
									<Input
										id="paper-vat"
										value={vat}
										onChange={event => setVat(event.target.value)}
									/>
								</div>
								<div className="space-y-1.5">
									<Label htmlFor="paper-exempt">Exempt</Label>
									<Input
										id="paper-exempt"
										value={exempt}
										onChange={event => setExempt(event.target.value)}
									/>
								</div>
								<div className="space-y-1.5">
									<Label htmlFor="paper-zero">Zero-rated</Label>
									<Input
										id="paper-zero"
										value={zeroRated}
										onChange={event => setZeroRated(event.target.value)}
									/>
								</div>
							</div>
							<div className="space-y-1.5">
								<Label htmlFor="paper-total">Total</Label>
								<Input
									id="paper-total"
									value={total}
									placeholder="Leave blank to add the amounts"
									onChange={event => setTotal(event.target.value)}
								/>
							</div>
							<div className="space-y-1.5">
								<Label htmlFor="paper-details">Details</Label>
								<Input
									id="paper-details"
									value={details}
									onChange={event => setDetails(event.target.value)}
								/>
							</div>
						</fieldset>
						{formError ? (
							<p role="alert" className="text-destructive text-sm">
								{formError}
							</p>
						) : null}
						{submitted ? (
							<div className="flex flex-wrap gap-2">
								<Button
									type="button"
									variant="outline"
									disabled={saving}
									onClick={() => void report.refetch()}
								>
									Refresh register
								</Button>
								<Button
									type="button"
									variant="outline"
									disabled={writeBlocked}
									onClick={() => {
										setSubmitted(null)
										setFormError(null)
									}}
								>
									Edit after reviewing register
								</Button>
							</div>
						) : null}
						<DialogFooter>
							<Button
								type="button"
								variant="outline"
								disabled={saving}
								onClick={() => setOpen(false)}
							>
								Close
							</Button>
							<Button type="submit" disabled={writeBlocked}>
								{saving ? "Saving…" : submitted ? "Retry same paper record" : "Save paper evidence"}
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>
		</PsmsModulePage>
	)
}
