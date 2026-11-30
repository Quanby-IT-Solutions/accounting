"use client"

import { useEffect, useMemo, useState } from "react"
import { CheckmarkCircle02Icon, TaskDone01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

type ReportKey = "ICS" | "PAR" | "RLSDDP" | "RPCI" | "RPCPPE"
type ReportStatus = "Missing" | "Draft" | "Submitted" | "Approved"

type ReportItem = {
	key: ReportKey
	name: string
	required: boolean
	status: ReportStatus
	lastUpdated: string
}

type PackageStatus = "Draft" | "For Review" | "Approved" | "Submitted"

type PackageRecord = {
	id: string
	name: string
	period: string
	fundCluster: string
	version: number
	checksum: string
	status: PackageStatus
	reportsIncluded: ReportKey[]
	createdAt: string
	updatedAt: string
	updatedBy: string
}

const INITIAL_REPORTS: ReportItem[] = []

function formatDateTime(value: string) {
	return new Date(value).toLocaleString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	})
}

function statusClassName(status: ReportStatus | PackageStatus) {
	if (status === "Approved")
		return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
	if (status === "Submitted")
		return "bg-indigo-100 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300"
	if (status === "For Review")
		return "bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
	if (status === "Draft") return "bg-slate-100 dark:bg-muted/65 text-slate-700 dark:text-slate-300"
	return "bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300"
}

function checksum(input: string) {
	let hash = 0
	for (let i = 0; i < input.length; i += 1) {
		hash = (hash << 5) - hash + input.charCodeAt(i)
		hash |= 0
	}
	return `PKG-${Math.abs(hash).toString(16).toUpperCase().padStart(8, "0")}`
}

export default function Page() {
	const [period, setPeriod] = useState("2026-06")
	const [fundCluster, setFundCluster] = useState("Regular Agency Fund")
	const [packageName, setPackageName] = useState("GAM Mid-Year Compliance Bundle")
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [reportsPage, setReportsPage] = useState(1)
	const [packagesPage, setPackagesPage] = useState(1)
	const { value: reports, setValue: setReports } = useGamCollectionState<ReportItem[]>({
		moduleKey: "reports-compile-reports",
		collectionKey: "reports",
		initialValue: INITIAL_REPORTS,
	})
	const { value: packages, setValue: setPackages } = useGamCollectionState<PackageRecord[]>({
		moduleKey: "reports-compile-reports",
		collectionKey: "packages",
		initialValue: [],
	})
	const [error, setError] = useState<string | null>(null)

	const completeness = useMemo(() => {
		const requiredReports = reports.filter(report => report.required)
		const missing = requiredReports.filter(report => report.status !== "Approved")
		return {
			complete: missing.length === 0,
			missing,
			requiredCount: requiredReports.length,
			approvedCount: requiredReports.length - missing.length,
		}
	}, [reports])
	const [pageSize, setPageSize] = useState(10)
	const reportsTotalPages = Math.max(1, Math.ceil(reports.length / pageSize))
	const paginatedReports = useMemo(() => {
		const start = (reportsPage - 1) * pageSize
		return reports.slice(start, start + pageSize)
	}, [reports, reportsPage])
	const packagesTotalPages = Math.max(1, Math.ceil(packages.length / pageSize))
	const paginatedPackages = useMemo(() => {
		const start = (packagesPage - 1) * pageSize
		return packages.slice(start, start + pageSize)
	}, [packages, packagesPage])
	useEffect(() => {
		if (reportsPage > reportsTotalPages) setReportsPage(reportsTotalPages)
	}, [reportsPage, reportsTotalPages])
	useEffect(() => {
		if (packagesPage > packagesTotalPages) setPackagesPage(packagesTotalPages)
	}, [packagesPage, packagesTotalPages])

	function updateReportStatus(key: ReportKey, status: ReportStatus) {
		setReports(prev =>
			prev.map(item =>
				item.key === key ? { ...item, status, lastUpdated: new Date().toISOString() } : item
			)
		)
	}

	function createPackage() {
		setError(null)
		if (packageName.trim().length < 5) {
			setError("Package name must be at least 5 characters.")
			return false
		}
		if (!completeness.complete) {
			setError("Cannot create package while required GAM reports are not approved.")
			return false
		}

		const related = packages.filter(
			item => item.period === period && item.fundCluster === fundCluster
		)
		const version = related.length + 1
		const reportKeys = reports.filter(item => item.status === "Approved").map(item => item.key)
		const signature = checksum(
			`${packageName}|${period}|${fundCluster}|${version}|${reportKeys.join(",")}`
		)
		const now = new Date().toISOString()

		setPackages(prev => [
			{
				id: `GAM-PKG-${String(prev.length + 1).padStart(4, "0")}`,
				name: packageName.trim(),
				period,
				fundCluster,
				version,
				checksum: signature,
				status: "Draft",
				reportsIncluded: reportKeys,
				createdAt: now,
				updatedAt: now,
				updatedBy: "reports.coordinator",
			},
			...prev,
		])

		return true
	}

	function updatePackageStatus(id: string, status: PackageStatus) {
		setPackages(prev =>
			prev.map(item =>
				item.id === id
					? {
							...item,
							status,
							updatedAt: new Date().toISOString(),
							updatedBy: "reports.approver",
						}
					: item
			)
		)
	}

	return (
		<PsmsModulePage
			title="Compile Reports"
			description="Compile GAM report package with completeness checks, version/checksum tracking, and approval/submission workflow."
			headerChildren={
				<ModuleHeaderActions
					createLabel="Create Package"
					onCreate={() => setIsCreateOpen(true)}
					storyTitle="Compile Reports User Stories"
					story="As a Supply/Property/Accounting lead, I want to compile GAM report packages from one workspace so completeness checks, approvals, and submissions are centralized."
					regulatoryBasis="GAM Volume II report packaging and audit-trail controls."
					schemaReference="compile_reports"
					schemaColumns={[
						"compileNo",
						"period",
						"fundCluster",
						"packageName",
						"requiredReportsApproved",
						"packageReadiness",
						"status",
					]}
					acceptanceChecks={[
						"Search/filter configuration is available before the package table.",
						"Compiled package records are listed in a status-driven table.",
						"Create package action is provided from the page header and modal form.",
					]}
				/>
			}
		>
			<div className="space-y-4">
				<div className="bg-background rounded-lg border p-4">
					<div className="grid gap-3 md:grid-cols-4">
						<input
							type="month"
							value={period}
							onChange={event => setPeriod(event.target.value)}
							className="rounded-md border px-3 py-2 text-sm"
						/>
						<select
							value={fundCluster}
							onChange={event => setFundCluster(event.target.value)}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option>Regular Agency Fund</option>
							<option>Trust Fund</option>
							<option>Special Account</option>
						</select>
						<input
							value={packageName}
							onChange={event => setPackageName(event.target.value)}
							className="rounded-md border px-3 py-2 text-sm md:col-span-2"
							placeholder="Package name"
						/>
					</div>

					<div className="psms-stats-grid mt-3 grid gap-3 md:grid-cols-2">
						<ModuleMetricCard
							label="Required Reports Approved"
							value={`${completeness.approvedCount} / ${completeness.requiredCount}`}
							icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
						/>
						<ModuleMetricCard
							label="Package Readiness"
							value={
								<span
									className={
										completeness.complete
											? "text-emerald-700 dark:text-emerald-300"
											: "text-amber-700 dark:text-amber-300"
									}
								>
									{completeness.complete ? "Ready" : "Incomplete"}
								</span>
							}
							icon={<HugeiconsIcon icon={TaskDone01Icon} className="size-5" />}
						/>
					</div>

					{error && <p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{error}</p>}
				</div>

				<div className="bg-background rounded-lg border p-4">
					<h2 className="mb-3 text-sm font-semibold">Report Completeness Matrix</h2>
					<div className="min-w-0">
						<RecordTableViewport>
							<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
								<thead className="dark:bg-muted/35 bg-gray-50">
									<tr>
										<th className="px-3 py-2 text-left">Report</th>
										<th className="px-3 py-2 text-left">Required</th>
										<th className="px-3 py-2 text-left">Status</th>
										<th className="px-3 py-2 text-left">Last Updated</th>
									</tr>
								</thead>
								<tbody>
									{paginatedReports.map(item => (
										<tr key={item.key} className="border-b">
											<td className="px-3 py-2">
												<p className="font-medium">{item.key}</p>
												<p className="text-muted-foreground text-xs">{item.name}</p>
											</td>
											<td className="px-3 py-2">{item.required ? "Yes" : "No"}</td>
											<td className="px-3 py-2">
												<select
													value={item.status}
													onChange={event =>
														updateReportStatus(item.key, event.target.value as ReportStatus)
													}
													className="rounded-md border px-2 py-1"
												>
													<option value="Missing">Missing</option>
													<option value="Draft">Draft</option>
													<option value="Submitted">Submitted</option>
													<option value="Approved">Approved</option>
												</select>
												<span
													className={`ml-2 inline-flex rounded-full px-2 py-0.5 text-xs ${statusClassName(item.status)}`}
												>
													{item.status}
												</span>
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs">
												{formatDateTime(item.lastUpdated)}
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</RecordTableViewport>
						<ModulePagination
							page={reportsPage}
							totalPages={reportsTotalPages}
							onPageChange={setReportsPage}
							pageSize={pageSize}
							onPageSizeChange={size => {
								setPageSize(size)
								setReportsPage(1)
								setPackagesPage(1)
							}}
						/>
					</div>
					{!completeness.complete && (
						<div className="mt-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
							<p className="font-medium">Missing approvals for required reports:</p>
							<p>{completeness.missing.map(item => `${item.key} (${item.status})`).join(", ")}</p>
						</div>
					)}
				</div>

				<div className="bg-background rounded-lg border p-4">
					<h2 className="mb-3 text-sm font-semibold">Compiled Packages</h2>
					<div className="min-w-0">
						<RecordTableViewport>
							<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
								<thead className="dark:bg-muted/35 bg-gray-50">
									<tr>
										<th className="px-3 py-2 text-left">Package</th>
										<th className="px-3 py-2 text-left">Version / Checksum</th>
										<th className="px-3 py-2 text-left">Status</th>
										<th className="px-3 py-2 text-left">Trail</th>
										<th className="px-3 py-2 text-left">Actions</th>
									</tr>
								</thead>
								<tbody>
									{packages.length === 0 && (
										<tr>
											<td className="text-muted-foreground px-3 py-4 text-sm" colSpan={5}>
												No packages generated yet.
											</td>
										</tr>
									)}
									{paginatedPackages.map(item => (
										<tr key={item.id} className="border-b align-top">
											<td className="px-3 py-2">
												<p className="font-medium">{item.id}</p>
												<p className="text-muted-foreground text-xs">{item.name}</p>
												<p className="text-muted-foreground text-xs">
													{item.period} • {item.fundCluster}
												</p>
												<p className="text-muted-foreground text-xs">
													Reports: {item.reportsIncluded.join(", ")}
												</p>
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs">
												<p>Version: v{item.version}</p>
												<p>Checksum: {item.checksum}</p>
											</td>
											<td className="px-3 py-2">
												<span
													className={`inline-flex rounded-full px-2 py-0.5 text-xs ${statusClassName(item.status)}`}
												>
													{item.status}
												</span>
											</td>
											<td className="text-muted-foreground px-3 py-2 text-xs">
												<p>Created: {formatDateTime(item.createdAt)}</p>
												<p>Updated: {formatDateTime(item.updatedAt)}</p>
												<p>User: {item.updatedBy}</p>
											</td>
											<td className="px-3 py-2">
												<RowActionsMenu
													label={`Actions for ${item.id}`}
													disabled={item.status === "Submitted"}
												>
													<div className="flex flex-wrap gap-1">
														{item.status === "Draft" && (
															<button
																onClick={() => updatePackageStatus(item.id, "For Review")}
																className="rounded border px-2 py-1 text-xs"
															>
																Send Review
															</button>
														)}
														{item.status === "For Review" && (
															<button
																onClick={() => updatePackageStatus(item.id, "Approved")}
																className="rounded border px-2 py-1 text-xs"
															>
																Approve
															</button>
														)}
														{item.status === "Approved" && (
															<button
																onClick={() => updatePackageStatus(item.id, "Submitted")}
																className="rounded border px-2 py-1 text-xs"
															>
																Submit
															</button>
														)}
													</div>
												</RowActionsMenu>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</RecordTableViewport>
						<ModulePagination
							page={packagesPage}
							totalPages={packagesTotalPages}
							onPageChange={setPackagesPage}
							pageSize={pageSize}
							onPageSizeChange={size => {
								setPageSize(size)
								setReportsPage(1)
								setPackagesPage(1)
							}}
						/>
					</div>
				</div>
			</div>

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title="Create Report Package"
				description="Left side is package form, right side is compilation preview."
				createLabel="Create Package Draft"
				error={error}
				onCreate={() => {
					if (createPackage()) {
						setIsCreateOpen(false)
					}
				}}
				form={
					<div className="grid gap-2 md:grid-cols-2">
						<input
							type="month"
							value={period}
							onChange={event => setPeriod(event.target.value)}
							className="rounded-md border px-3 py-2 text-sm"
						/>
						<select
							value={fundCluster}
							onChange={event => setFundCluster(event.target.value)}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option>Regular Agency Fund</option>
							<option>Trust Fund</option>
							<option>Special Account</option>
						</select>
						<input
							value={packageName}
							onChange={event => setPackageName(event.target.value)}
							className="rounded-md border px-3 py-2 text-sm md:col-span-2"
							placeholder="Package name"
						/>
					</div>
				}
				preview={
					<div className="bg-background rounded-md border p-6">
						<h4 className="text-center text-2xl font-semibold tracking-wide">
							COMPILED PACKAGE PREVIEW
						</h4>
						<div className="mt-4 grid gap-2 border p-3 text-xs md:grid-cols-2">
							<p>
								<span className="font-semibold">Package Name:</span> {packageName || "-"}
							</p>
							<p>
								<span className="font-semibold">Period:</span> {period || "-"}
							</p>
							<p>
								<span className="font-semibold">Fund Cluster:</span> {fundCluster}
							</p>
							<p>
								<span className="font-semibold">Version:</span> v
								{packages.filter(item => item.period === period && item.fundCluster === fundCluster)
									.length + 1}
							</p>
							<p className="md:col-span-2">
								<span className="font-semibold">Required Reports Approved:</span>{" "}
								{completeness.approvedCount}/{completeness.requiredCount}
							</p>
							<p className="text-muted-foreground md:col-span-2">
								Included Reports:{" "}
								{reports
									.filter(item => item.status === "Approved")
									.map(item => item.key)
									.join(", ") || "-"}
							</p>
						</div>
					</div>
				}
			/>
		</PsmsModulePage>
	)
}
