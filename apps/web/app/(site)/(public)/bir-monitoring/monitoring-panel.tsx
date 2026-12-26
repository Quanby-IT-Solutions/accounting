"use client"

import { useEffect, useLayoutEffect, useRef, useState } from "react"

import type { VatOnLocalSalesRemittance, VatOnLocalSalesSummary } from "@repo/contracts"

import { Button } from "@/core/components/ui/button"
import { loginRedirectPath } from "@/core/lib/return-path"
import type { V1Inputs } from "@/services/orpc/contract-types"
import { useSignOutMutation } from "@/features/auth/api/session.hooks"

import { CompanyExport } from "./company-export"
import Loading from "./loading"

const categories = {
	"invoices": "Invoices",
	"adjustments": "Adjustments",
	"payments": "Payments and reversals",
	"archive": "Document archive",
	"audit": "Audit log",
	"delivery": "Buyer delivery",
	"transmission": "Certification transmissions",
	"continuity": "Continuity and recovery tests",
	"monitoring": "Monitoring activity",
	"operational-filings": "Operational report packages",
}
type Kind = Exclude<keyof typeof categories, "operational-filings">
type Company = { id: string; name: string }
type OfficerFiling = {
	id: string
	from: string
	to: string
	publishedAt: string
	sha256: string
	acknowledgedAt: string | null
}
type OfficerFilings = {
	companyId: string
	year: number
	page: number
	hasMore: boolean
	filings: OfficerFiling[]
}
type Exercise = V1Inputs["operationsReport"]["recordExercise"]
type ExerciseType = Exercise["exerciseType"]
type ContinuityEvidence = Pick<
	Exercise,
	"exerciseType" | "performedOn" | "result" | "planVersion" | "evidenceReference"
> & {
	recordedAt: string
}
const exerciseLabels = {
	"continuity": "Business continuity",
	"recovery": "Disaster recovery",
	"backup": "Backup",
	"failover": "Failover",
	"incident-response": "Incident response",
} satisfies Record<ExerciseType, string>
const resultLabels = { pass: "Pass", partial: "Partial", fail: "Fail" } satisfies Record<
	Exercise["result"],
	string
>
type TransmissionEvidence = {
	profile: string
	submissionId: string
	submitId: string | null
	payloadSha256?: string
	queuedAt?: string
	submittedAt?: string | null
	acceptedAt?: string | null
	attemptNo?: number
	action?: "submit" | "inquiry"
	attemptCount?: number
	retryCount?: number
	resultCode: string | null
	httpStatus?: number | null
	acknowledgmentId: string | null
	acknowledgedAt?: string | null
	providerRespondedAt?: string | null
	preparedAt?: string | null
	isRetransmission?: boolean | null
	completedAt?: string | null
	nextRetryAt?: string | null
	rejectionMessage?: string | null
	documentResults?: { invoiceUid: string; status: string; code: string; message?: string | null }[]
}
type ArchiveMetadata = {
	invoiceId: number
	paymentId: number | null
	kind: string
	event: string
	byteSize: number | null
	pdfSha256: string | null
	readyAt: string | null
}
type AuditEvidence = {
	actorId: string | null
	actorRole: string | null
	branchId: number | null
	terminalId: number | null
	activity: string
}
type SalesData = {
	branchId: number | null
	grossAmount: string | null
	discountAmount: string | null
	vatableSales: string | null
	vatExemptSales: string | null
	zeroRatedSales: string | null
	outputVat: string | null
	withholdingTax: string | null
	vatOnLocalSales?: VatOnLocalSalesSummary
}

const localVatRemittanceLabels = {
	buyer_goods_ecozone: "Buyer via BIR Form 0605",
	buyer_withholding: "Buyer via VAT withholding",
	seller_b2c: "Seller",
} satisfies Record<VatOnLocalSalesRemittance, string>

type Report = {
	company: Company
	year: number
	kind: Kind
	page: number
	exerciseType?: ExerciseType
	pageSize: number
	hasMore: boolean
	records: {
		id: string
		occurredAt: string
		reference: string
		status: string
		detail: string
		amount: string | null
		salesData?: SalesData
		archiveMetadata?: ArchiveMetadata
		auditEvidence?: AuditEvidence
		issuedInvoicePdfAvailable?: boolean
		issuedInvoiceJsonAvailable?: boolean
		creditMemoPdfAvailable?: boolean
		transmissionEvidence?: TransmissionEvidence
		continuityEvidence?: ContinuityEvidence
	}[]
}
const currentYear = Number(
	new Intl.DateTimeFormat("en", { timeZone: "Asia/Manila", year: "numeric" }).format(new Date())
)
const control = "bg-background h-10 rounded-md border px-3 text-sm"
const recordedDate = new Intl.DateTimeFormat("en-PH", {
	timeZone: "Asia/Manila",
	dateStyle: "medium",
	timeStyle: "short",
})

function validFilingDay(value: unknown): value is string {
	if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
	const date = new Date(value)
	return Number.isFinite(date.getTime()) && date.toISOString().startsWith(`${value}T`)
}

function validFilingTime(value: unknown): value is string {
	return typeof value === "string" && Number.isFinite(Date.parse(value))
}

function verifiedFiling(row: OfficerFiling, year: number) {
	return (
		row &&
		typeof row.id === "string" &&
		/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(row.id) &&
		validFilingDay(row.from) &&
		validFilingDay(row.to) &&
		row.from <= row.to &&
		row.to.startsWith(`${year}-`) &&
		typeof row.sha256 === "string" &&
		/^[a-f0-9]{64}$/.test(row.sha256) &&
		validFilingTime(row.publishedAt) &&
		(row.acknowledgedAt === null ||
			(validFilingTime(row.acknowledgedAt) &&
				Date.parse(row.acknowledgedAt) >= Date.parse(row.publishedAt)))
	)
}

function OperationalFilingsTable({
	data,
	pendingId,
	onAcknowledge,
}: {
	data: OfficerFilings
	pendingId?: string
	onAcknowledge: (filing: OfficerFiling) => void
}) {
	if (data.filings.length === 0)
		return <p role="status">No operational report packages shared for this selection.</p>
	return (
		<ul className="divide-y rounded-lg border">
			{data.filings.map(filing => (
				<li key={filing.id} className="space-y-2 p-4 text-sm">
					<h2 className="font-medium">
						{filing.from} to {filing.to}
					</h2>
					<p className="text-muted-foreground break-all">Package {filing.id}</p>
					<p className="text-muted-foreground">
						Shared {recordedDate.format(new Date(filing.publishedAt))} PHT
					</p>
					<p className="text-muted-foreground text-xs">
						SHA-256 <code className="break-all">{filing.sha256}</code>
					</p>
					<div className="flex flex-wrap items-center gap-3">
						<a
							className="text-primary underline underline-offset-2"
							href={`/api/v1/bir-monitoring/operational-filing?${new URLSearchParams({ companyId: data.companyId, id: filing.id })}`}
							aria-label={`Download operational report package ${filing.id}`}
							download
						>
							Download package JSON
						</a>
						{filing.acknowledgedAt ? (
							<p>
								Portal receipt acknowledged {recordedDate.format(new Date(filing.acknowledgedAt))}{" "}
								PHT
							</p>
						) : (
							<Button
								type="button"
								variant="outline"
								size="sm"
								disabled={Boolean(pendingId)}
								aria-label={`Acknowledge receipt of package ${filing.id}`}
								onClick={() => onAcknowledge(filing)}
							>
								{pendingId === filing.id ? "Acknowledging…" : "Acknowledge receipt"}
							</Button>
						)}
					</div>
				</li>
			))}
		</ul>
	)
}

function ContinuityTable({ report }: { report: Report }) {
	return (
		<div className="overflow-x-auto rounded-lg border">
			<table className="w-full text-left text-sm">
				<caption className="sr-only">
					{report.company.name} exercise records, {report.year}
				</caption>
				<thead className="bg-muted">
					<tr>
						{[
							"Completed (PHT)",
							"Test type",
							"Result",
							"Plan version",
							"Evidence reference",
							"Recorded (PHT)",
						].map(label => (
							<th key={label} scope="col" className="px-4 py-3">
								{label}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{report.records.map(row => {
						const evidence = row.continuityEvidence!
						return (
							<tr key={row.id} className="border-t">
								<td className="px-4 py-3 whitespace-nowrap tabular-nums">
									<time dateTime={evidence.performedOn}>{evidence.performedOn}</time>
								</td>
								<td className="px-4 py-3">{exerciseLabels[evidence.exerciseType]}</td>
								<td className="px-4 py-3">{resultLabels[evidence.result]}</td>
								<td className="px-4 py-3 break-all">{evidence.planVersion}</td>
								<td className="px-4 py-3 break-all">{evidence.evidenceReference}</td>
								<td className="px-4 py-3 whitespace-nowrap">
									<time dateTime={evidence.recordedAt}>
										{recordedDate.format(new Date(evidence.recordedAt))}
									</time>
								</td>
							</tr>
						)
					})}
					{report.records.length === 0 && (
						<tr>
							<td colSpan={6} className="p-5 text-center">
								No completed exercise records for this selection.
							</td>
						</tr>
					)}
				</tbody>
			</table>
		</div>
	)
}

function EvidenceFields({
	fields,
}: {
	fields: ReadonlyArray<readonly [string, string | number | null | undefined]>
}) {
	return (
		<dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-1">
			{fields.map(([label, value]) =>
				value === null || value === undefined ? null : (
					<div key={label} className="contents">
						<dt className="text-muted-foreground">{label}</dt>
						<dd className="break-all tabular-nums">{value}</dd>
					</div>
				)
			)}
		</dl>
	)
}

function RecordEvidence({ kind, row }: { kind: Kind; row: Report["records"][number] }) {
	if (kind === "invoices" && row.salesData) {
		const sales = row.salesData
		const localVat = sales.vatOnLocalSales
		return (
			<details key={row.id}>
				<summary className="text-primary cursor-pointer">View sales amounts</summary>
				<EvidenceFields
					fields={[
						["Issuing branch ID", sales.branchId],
						[
							localVat ? "Gross transaction value" : "Gross amount",
							localVat?.grossTransactionValue ?? sales.grossAmount,
						],
						["Discount", sales.discountAmount],
						["VATable sales", sales.vatableSales],
						["VAT-exempt sales", sales.vatExemptSales],
						["Zero-rated sales", sales.zeroRatedSales],
						[localVat ? "Seller output VAT" : "Output VAT", sales.outputVat],
						["VAT on Local Sales", localVat?.vatAmount],
						["VAT remitted by", localVat && localVatRemittanceLabels[localVat.remittance]],
						[localVat ? "Creditable withholding tax" : "Withholding tax", sales.withholdingTax],
						["Amount due to seller", localVat?.amountDueToSeller],
					]}
				/>
			</details>
		)
	}
	if (kind === "archive" && row.archiveMetadata) {
		const archive = row.archiveMetadata
		return (
			<details key={row.id}>
				<summary className="text-primary cursor-pointer">View archive metadata</summary>
				<EvidenceFields
					fields={[
						["Archive ID", row.id],
						["Invoice ID", archive.invoiceId],
						["Payment ID", archive.paymentId],
						["Ready at", archive.readyAt],
						["PDF bytes", archive.byteSize],
						["PDF SHA-256", archive.pdfSha256],
					]}
				/>
			</details>
		)
	}
	if (kind === "audit" && row.auditEvidence) {
		const audit = row.auditEvidence
		return (
			<details key={row.id}>
				<summary className="text-primary cursor-pointer">View audit event</summary>
				<EvidenceFields
					fields={[
						["Event ID", row.id],
						["User ID", audit.actorId],
						["Role", audit.actorRole],
						["Branch ID", audit.branchId],
						["Terminal ID", audit.terminalId],
						["Activity", audit.activity],
					]}
				/>
			</details>
		)
	}
	return null
}

function InvoiceDownloads({
	companyId,
	row,
}: {
	companyId: string
	row: Report["records"][number]
}) {
	const formats = [
		{
			format: "pdf",
			label: "Download issued invoice PDF",
			available: row.issuedInvoicePdfAvailable,
		},
		{
			format: "json",
			label: "Download invoice sales data JSON",
			available: row.issuedInvoiceJsonAvailable,
		},
	]
	return formats
		.filter(file => file.available === true)
		.map(({ format, label }) => (
			<a
				key={format}
				className="text-primary mr-3 inline-block underline underline-offset-2"
				href={`/api/v1/bir-monitoring/issued-invoice?${new URLSearchParams({ companyId, invoiceId: row.id, format })}`}
				aria-label={`${label} for ${row.reference}`}
				download
			>
				{label}
			</a>
		))
}

function TransmissionDetails({ evidence }: { evidence: TransmissionEvidence }) {
	const dispatchType =
		evidence.isRetransmission === null || evidence.isRetransmission === undefined
			? null
			: evidence.isRetransmission
				? "Retransmission"
				: "Initial submission"
	const fields = [
		["Profile", evidence.profile],
		["Submission record ID", evidence.submissionId],
		["EIS submit ID", evidence.submitId],
		["Payload SHA-256", evidence.payloadSha256],
		["Queued", evidence.queuedAt],
		["First dispatch prepared", evidence.submittedAt],
		["Accepted", evidence.acceptedAt],
		["Attempt number", evidence.attemptNo],
		["Operation", evidence.action === "inquiry" ? "Status inquiry" : evidence.action],
		["Total attempts", evidence.attemptCount],
		["Retries", evidence.retryCount],
		["Result code", evidence.resultCode],
		["HTTP status", evidence.httpStatus],
		["Dispatch prepared", evidence.preparedAt],
		["Dispatch type", dispatchType],
		["Acknowledgment ID", evidence.acknowledgmentId],
		["Received by Quanby", evidence.acknowledgedAt],
		["BIR response time", evidence.providerRespondedAt],
		["Attempt completed", evidence.completedAt],
		["Next retry", evidence.nextRetryAt],
	] as const
	return (
		<details className="space-y-2">
			<summary className="text-primary cursor-pointer">View transmission evidence</summary>
			<dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-1">
				{fields.map(([label, value]) =>
					value === null || value === undefined ? null : (
						<div key={label} className="contents">
							<dt className="text-muted-foreground">{label}</dt>
							<dd className="break-all tabular-nums">{value}</dd>
						</div>
					)
				)}
			</dl>
			{evidence.rejectionMessage ? <p>{evidence.rejectionMessage}</p> : null}
			{evidence.documentResults?.length ? (
				<ul className="space-y-1" aria-label="BIR document validation results">
					{evidence.documentResults.map(result => (
						<li key={result.invoiceUid} className="rounded border px-2 py-1">
							<div className="font-medium break-all">{result.invoiceUid}</div>
							<div>{[result.status, result.code, result.message].filter(Boolean).join(" · ")}</div>
						</li>
					))}
				</ul>
			) : null}
		</details>
	)
}

function useLiveRead<T>(path: string | null, revision: number) {
	const [result, setResult] = useState<{
		path: string
		revision: number
		data?: T
		error?: string
	}>()
	useEffect(() => {
		setResult(undefined)
		if (!path) return
		const controller = new AbortController()
		async function load(url: string) {
			try {
				const response = await fetch(url, {
					credentials: "same-origin",
					cache: "no-store",
					signal: controller.signal,
					redirect: "error",
				})
				if (controller.signal.aborted) return
				if (response.status === 401) {
					window.location.replace(loginRedirectPath("/bir-monitoring"))
					throw new Error("Your session has expired.")
				}
				if (response.status === 403)
					throw new Error("Your account does not have access to these monitoring records.")
				if (!response.ok || response.headers.get("X-QAcctg-Offline-Data") === "1")
					throw new Error("Live monitoring records could not be loaded.")
				const data = (await response.json()) as T
				if (!controller.signal.aborted) setResult({ path: url, revision, data })
			} catch (error) {
				if (!controller.signal.aborted)
					setResult({
						path: url,
						revision,
						error:
							error instanceof Error ? error.message : "Monitoring records could not be loaded.",
					})
			}
		}
		void load(path)
		return () => controller.abort()
	}, [path, revision])
	return result?.path === path && result?.revision === revision ? result : undefined
}

export function MonitoringPanel() {
	const signOut = useSignOutMutation()
	const [signingOut, setSigningOut] = useState(false)
	const [connected, setConnected] = useState<boolean | null>(null)
	const [revision, setRevision] = useState(0)
	const [companyId, setCompanyId] = useState("")
	const [yearText, setYearText] = useState(String(currentYear))
	const [category, setCategory] = useState<keyof typeof categories>("invoices")
	const kind = category === "operational-filings" ? null : category
	const [exerciseType, setExerciseType] = useState<ExerciseType | "">("")
	const [page, setPage] = useState(1)
	const acknowledgment = useRef<AbortController | null>(null)
	const [pendingAck, setPendingAck] = useState<{
		path: string
		revision: number
		id?: string
		error?: string
	}>()
	useEffect(() => {
		const revalidate = () => {
			setConnected(navigator.onLine && document.visibilityState === "visible")
			setRevision(value => value + 1)
		}
		revalidate()
		window.addEventListener("online", revalidate)
		window.addEventListener("offline", revalidate)
		window.addEventListener("pageshow", revalidate)
		document.addEventListener("visibilitychange", revalidate)
		return () => {
			window.removeEventListener("online", revalidate)
			window.removeEventListener("offline", revalidate)
			window.removeEventListener("pageshow", revalidate)
			document.removeEventListener("visibilitychange", revalidate)
		}
	}, [])
	const directory = useLiveRead<{ companies: Company[] }>(
		connected && !signingOut ? "/api/v1/bir-monitoring/companies" : null,
		revision
	)
	const companies = Array.isArray(directory?.data?.companies) ? directory.data.companies : undefined
	const selected =
		companies?.find(company => company.id === companyId) ??
		(!companyId ? companies?.[0] : undefined)
	const year = Number(yearText)
	const yearValid = /^\d{4}$/.test(yearText) && year >= 1000 && year <= 9998
	const query = new URLSearchParams({
		companyId: selected?.id ?? "",
		year: yearText,
		...(kind ? { kind } : {}),
		page: String(page),
	})
	const path =
		selected && yearValid && connected && !signingOut
			? `/api/v1/bir-monitoring/${kind ? "records" : "operational-filings"}`
			: null
	const activeExerciseType = kind === "continuity" && exerciseType ? exerciseType : undefined
	if (activeExerciseType) query.set("exerciseType", activeExerciseType)
	const reportPath = path ? `${path}?${query}` : null
	const report = useLiveRead<Report>(kind ? reportPath : null, revision)
	const filingReport = useLiveRead<OfficerFilings>(kind ? null : reportPath, revision)
	useLayoutEffect(() => {
		setPendingAck(undefined)
		return () => {
			acknowledgment.current?.abort()
			acknowledgment.current = null
		}
	}, [reportPath, revision])
	const data = report?.data
	const validReport =
		data &&
		data.company?.id === selected?.id &&
		data.year === year &&
		data.page === page &&
		data.kind === kind &&
		data.exerciseType === activeExerciseType &&
		Array.isArray(data.records) &&
		(kind !== "continuity" ||
			data.records.every(row => {
				const evidence = row?.continuityEvidence
				return (
					evidence &&
					Object.hasOwn(exerciseLabels, evidence.exerciseType) &&
					Object.hasOwn(resultLabels, evidence.result) &&
					Number.isFinite(Date.parse(evidence.recordedAt)) &&
					(!activeExerciseType || evidence.exerciseType === activeExerciseType)
				)
			}))
	const filingData = filingReport?.data
	const validFilings =
		filingData &&
		filingData.companyId === selected?.id &&
		filingData.year === year &&
		filingData.page === page &&
		typeof filingData.hasMore === "boolean" &&
		Array.isArray(filingData.filings) &&
		filingData.filings.every(row => verifiedFiling(row, year))
	const currentAck =
		pendingAck?.path === reportPath && pendingAck?.revision === revision ? pendingAck : undefined

	async function acknowledgeReceipt(filing: OfficerFiling) {
		if (
			!validFilings ||
			!filingData ||
			!reportPath ||
			acknowledgment.current ||
			!navigator.onLine ||
			document.visibilityState !== "visible" ||
			signingOut ||
			filing.acknowledgedAt
		)
			return
		const controller = new AbortController()
		acknowledgment.current = controller
		const companyId = filingData.companyId
		setPendingAck({ path: reportPath, revision, id: filing.id })
		try {
			const response = await fetch("/api/v1/bir-monitoring/operational-filing-acknowledgment", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ companyId, id: filing.id, sha256: filing.sha256 }),
				credentials: "same-origin",
				cache: "no-store",
				redirect: "error",
				signal: controller.signal,
			})
			if (controller.signal.aborted) return
			if (response.status === 401) {
				setRevision(value => value + 1)
				window.location.replace(loginRedirectPath("/bir-monitoring"))
				return
			}
			if (response.status === 403) {
				setRevision(value => value + 1)
				return
			}
			if (!response.ok || response.headers.get("X-QAcctg-Offline-Data") === "1")
				throw new Error(
					"Receipt could not be acknowledged. Refresh the package list and try again."
				)
			const result = (await response.json()) as {
				companyId?: string
				id?: string
				sha256?: string
				acknowledgedAt?: string
			} | null
			if (controller.signal.aborted) return
			if (
				result?.companyId !== companyId ||
				result.id !== filing.id ||
				result.sha256 !== filing.sha256 ||
				!validFilingTime(result.acknowledgedAt) ||
				Date.parse(result.acknowledgedAt) < Date.parse(filing.publishedAt)
			)
				throw new Error("The acknowledgment could not be verified. Refresh the package list.")
			setPendingAck(undefined)
			setRevision(value => value + 1)
		} catch (error) {
			if (!controller.signal.aborted)
				setPendingAck({
					path: reportPath,
					revision,
					error: error instanceof Error ? error.message : "Receipt could not be acknowledged.",
				})
		} finally {
			if (acknowledgment.current === controller) acknowledgment.current = null
		}
	}
	const error =
		directory?.error ||
		report?.error ||
		filingReport?.error ||
		((directory?.data && !Array.isArray(companies)) ||
		(data && !validReport) ||
		(filingData !== undefined && !validFilings)
			? "The monitoring response could not be verified."
			: "")
	if (signingOut)
		return (
			<main role="status" className="mx-auto max-w-7xl p-8">
				Signing out…
			</main>
		)
	return (
		<main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8 sm:px-8">
			<header className="flex flex-wrap items-center justify-between gap-4">
				<h1 className="text-3xl font-semibold">BIR monitoring</h1>
				<div className="flex gap-2">
					<Button variant="outline" onClick={() => setRevision(value => value + 1)}>
						Refresh
					</Button>
					<Button
						variant="outline"
						onClick={() => {
							setSigningOut(true)
							setRevision(value => value + 1)
							signOut.mutate(undefined, { onError: () => setSigningOut(false) })
						}}
					>
						Sign out
					</Button>
				</div>
			</header>
			{connected === false ? (
				<p role="status">An online connection is required to view monitoring records.</p>
			) : !directory ? (
				<Loading />
			) : null}
			{error ? (
				<p role="alert" className="rounded-md border p-4">
					{error}
				</p>
			) : null}
			{companies?.length === 0 ? (
				<p role="status">Your account has no active company grants.</p>
			) : null}
			{companies?.length ? (
				<section
					aria-label="Report filters"
					className={`grid gap-4 rounded-lg border p-4 sm:grid-cols-2 ${kind === "continuity" ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}
				>
					<label className="grid gap-2 text-sm font-medium">
						Company
						<select
							className={control}
							value={selected?.id ?? ""}
							onChange={e => {
								setCompanyId(e.target.value)
								setPage(1)
							}}
						>
							<option value="" disabled>
								Select a company
							</option>
							{companies.map(c => (
								<option key={c.id} value={c.id}>
									{c.name}
								</option>
							))}
						</select>
					</label>
					<label className="grid gap-2 text-sm font-medium">
						Reporting year
						<input
							className={control}
							value={yearText}
							maxLength={4}
							inputMode="numeric"
							onChange={e => {
								setYearText(e.target.value)
								setPage(1)
							}}
						/>
					</label>
					<label className="grid gap-2 text-sm font-medium">
						Record category
						<select
							className={control}
							value={category}
							onChange={e => {
								setCategory(e.target.value as keyof typeof categories)
								setPage(1)
							}}
						>
							{Object.entries(categories).map(([key, label]) => (
								<option key={key} value={key}>
									{label}
								</option>
							))}
						</select>
					</label>
					{kind === "continuity" ? (
						<label className="grid gap-2 text-sm font-medium">
							Test type
							<select
								id="monitoring-exercise-type"
								className={control}
								value={exerciseType}
								onChange={event => {
									setExerciseType(event.target.value as ExerciseType | "")
									setPage(1)
								}}
							>
								<option value="">All test types</option>
								{Object.entries(exerciseLabels).map(([type, label]) => (
									<option key={type} value={type}>
										{label}
									</option>
								))}
							</select>
						</label>
					) : null}
				</section>
			) : null}
			{selected ? (
				<CompanyExport key={`${selected.id}:${revision}`} companyId={selected.id} />
			) : null}
			{selected && !yearValid ? (
				<p role="status">Enter a reporting year from 1000 to 9998.</p>
			) : null}
			{reportPath && !(kind ? report : filingReport) ? <Loading /> : null}
			{validFilings ? (
				<section aria-label={categories["operational-filings"]} className="space-y-4">
					{currentAck?.error ? <p role="alert">{currentAck.error}</p> : null}
					<OperationalFilingsTable
						data={filingData}
						pendingId={currentAck?.id}
						onAcknowledge={filing => void acknowledgeReceipt(filing)}
					/>
				</section>
			) : null}
			{kind && validReport ? (
				<section aria-label={categories[kind]} className="space-y-4">
					{kind === "continuity" ? (
						<ContinuityTable report={data} />
					) : (
						<div className="overflow-x-auto rounded-lg border">
							<table className="w-full text-left text-sm">
								<caption className="sr-only">
									{selected?.name} {categories[kind]}, {year}
								</caption>
								<thead className="bg-muted">
									<tr>
										{["Date and time", "Reference", "Status", "Details", "Amount (PHP)"].map(
											label => (
												<th key={label} scope="col" className="px-4 py-3">
													{label}
												</th>
											)
										)}
									</tr>
								</thead>
								<tbody>
									{data.records.map(row => (
										<tr key={row.id} className="border-t">
											<td className="px-4 py-3 whitespace-nowrap">{row.occurredAt}</td>
											<td className="px-4 py-3">{row.reference}</td>
											<td className="px-4 py-3">{row.status}</td>
											<td className="space-y-1 px-4 py-3">
												<div>{row.detail}</div>
												<RecordEvidence kind={kind} row={row} />
												{kind === "invoices" ? (
													<InvoiceDownloads companyId={data.company.id} row={row} />
												) : null}
												{kind === "transmission" && row.transmissionEvidence ? (
													<TransmissionDetails evidence={row.transmissionEvidence} />
												) : null}
												{kind === "adjustments" && row.creditMemoPdfAvailable === true ? (
													<a
														className="text-primary inline-block underline underline-offset-2"
														href={`/api/v1/bir-monitoring/credit-memo-pdf?${new URLSearchParams({
															companyId: data.company.id,
															adjustmentId: row.id,
														})}`}
														aria-label={`Download Credit Memo ${row.reference} PDF`}
														download
													>
														Download Credit Memo PDF
													</a>
												) : null}
											</td>
											<td className="px-4 py-3 tabular-nums">{row.amount ?? "—"}</td>
										</tr>
									))}
									{!data.records.length && (
										<tr>
											<td colSpan={5} className="p-5 text-center">
												No records for this selection.
											</td>
										</tr>
									)}
								</tbody>
							</table>
						</div>
					)}
				</section>
			) : null}
			{validReport || validFilings ? (
				<nav aria-label="Report pages" className="flex items-center justify-end gap-3">
					<Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
						Previous
					</Button>
					<span>Page {page}</span>
					<Button
						variant="outline"
						disabled={!(validFilings ? filingData.hasMore : data?.hasMore)}
						onClick={() => setPage(page + 1)}
					>
						Next
					</Button>
				</nav>
			) : null}
		</main>
	)
}
