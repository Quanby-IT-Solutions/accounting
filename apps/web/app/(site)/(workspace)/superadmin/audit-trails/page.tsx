"use client"

import { useEffect, useMemo, useState } from "react"
import {
	Activity02Icon,
	Delete02Icon,
	RefreshIcon,
	TaskDone02Icon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { DataTableSkeleton } from "@/core/components/data-table/data-table-skeleton"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/core/components/ui/dialog"
import { getApiUrl } from "@/core/lib/utils"
import { useRealtimeRefresh } from "@/services/realtime/use-realtime-refresh"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import {
	ModuleMetricCard,
	ModulePagination,
	ModuleSearchFilterRow,
	ModuleSection,
	ModuleTableShell,
} from "@/features/gam/components/module-primitives"

type AuditLogRecord = {
	id: number
	moduleKey: string
	collectionKey: string
	action: string
	description: string | null
	metadata: Record<string, unknown> | null
	createdAt: string
	actorId: string | null
	actor: string
}

type LogsResponse = {
	items: AuditLogRecord[]
	page: number
	pageSize: number
	total: number
	totalPages: number
	stats: {
		total: number
		upserts: number
		deletes: number
		other: number
	}
}

function buildApiBase() {
	const baseUrl = getApiUrl().replace(/\/+$/, "")
	const apiBase = /\/api$/i.test(baseUrl) ? baseUrl : `${baseUrl}/api`
	const apiVersion = "v1"
	return `${apiBase}/${apiVersion}`
}

function formatDateTime(value: string) {
	return new Date(value).toLocaleString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	})
}

function prettyModule(value: string) {
	return value.replace(/[-_]/g, " ").replace(/\b\w/g, char => char.toUpperCase())
}

function prettyAction(value: string) {
	return value.replace(/[-_]/g, " ").replace(/\b\w/g, char => char.toUpperCase())
}

export default function Page() {
	const [records, setRecords] = useState<AuditLogRecord[]>([])
	const [stats, setStats] = useState<LogsResponse["stats"]>({
		total: 0,
		upserts: 0,
		deletes: 0,
		other: 0,
	})
	const [search, setSearch] = useState("")
	const [moduleKey, setModuleKey] = useState("")
	const [action, setAction] = useState("")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)
	const [totalPages, setTotalPages] = useState(1)
	const [total, setTotal] = useState(0)
	const [loading, setLoading] = useState(false)
	const [selectedLog, setSelectedLog] = useState<AuditLogRecord | null>(null)
	const [refreshTick, setRefreshTick] = useState(0)
	useRealtimeRefresh(() => setRefreshTick(value => value + 1))

	const availableModules = useMemo(() => {
		return Array.from(new Set(records.map(record => record.moduleKey))).sort((a, b) =>
			a.localeCompare(b)
		)
	}, [records])

	const availableActions = useMemo(() => {
		return Array.from(new Set(records.map(record => record.action))).sort((a, b) =>
			a.localeCompare(b)
		)
	}, [records])

	useEffect(() => {
		let cancelled = false

		async function fetchLogs() {
			setLoading(true)
			try {
				const params = new URLSearchParams({
					page: String(page),
					pageSize: String(pageSize),
				})
				if (search.trim()) params.set("search", search.trim())
				if (moduleKey) params.set("moduleKey", moduleKey)
				if (action) params.set("action", action)

				const response = await fetch(`${buildApiBase()}/gam/state/logs?${params.toString()}`, {
					credentials: "include",
					cache: "no-store",
				})
				if (!response.ok) return
				const data = (await response.json()) as LogsResponse
				if (cancelled) return
				setRecords(data.items)
				setStats(data.stats)
				setTotal(data.total)
				setTotalPages(data.totalPages)
			} finally {
				if (!cancelled) setLoading(false)
			}
		}

		void fetchLogs()

		return () => {
			cancelled = true
		}
	}, [search, moduleKey, action, page, pageSize, refreshTick])

	useEffect(() => {
		setPage(1)
	}, [search, moduleKey, action])

	if (loading && records.length === 0) {
		return (
			<PsmsModulePage
				title="Audit Trails"
				description="Audit Trails page for system activities with searchable event logs, module/action filters, and traceability across all GAM workspaces."
				headerChildren={
					<div className="flex items-center gap-2">
						<Button
							type="button"
							variant="outline"
							onClick={() => {
								setPage(1)
								setRefreshTick(prev => prev + 1)
							}}
						>
							<HugeiconsIcon icon={RefreshIcon} className="mr-1.5 h-4 w-4" />
							Refresh
						</Button>
					</div>
				}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Audit Trails"
			description="Audit Trails page for system activities with searchable event logs, module/action filters, and traceability across all GAM workspaces."
			headerChildren={
				<div className="flex items-center gap-2">
					<Button
						type="button"
						variant="outline"
						onClick={() => {
							setPage(1)
							setRefreshTick(prev => prev + 1)
						}}
					>
						<HugeiconsIcon icon={RefreshIcon} className="mr-1.5 h-4 w-4" />
						Refresh
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				<ModuleSection variant="plain">
					<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
						<ModuleMetricCard
							label="Total Logs"
							value={stats.total}
							icon={<HugeiconsIcon icon={Activity02Icon} className="h-5 w-5" />}
						/>
						<ModuleMetricCard
							label="Upsert Actions"
							value={stats.upserts}
							icon={<HugeiconsIcon icon={TaskDone02Icon} className="h-5 w-5" />}
						/>
						<ModuleMetricCard
							label="Delete Actions"
							value={stats.deletes}
							icon={<HugeiconsIcon icon={Delete02Icon} className="h-5 w-5" />}
						/>
						<ModuleMetricCard
							label="Other Actions"
							value={stats.other}
							icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="h-5 w-5" />}
						/>
					</div>
				</ModuleSection>

				<ModuleSection>
					<ModuleSearchFilterRow>
						<input
							value={search}
							onChange={event => setSearch(event.target.value)}
							placeholder="Search actor, action, module, description"
							className="rounded-md border px-3 py-2 text-sm md:col-span-2"
						/>
						<select
							value={moduleKey}
							onChange={event => setModuleKey(event.target.value)}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option value="">All Modules</option>
							{availableModules.map(item => (
								<option key={item} value={item}>
									{prettyModule(item)}
								</option>
							))}
						</select>
						<select
							value={action}
							onChange={event => setAction(event.target.value)}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option value="">All Actions</option>
							{availableActions.map(item => (
								<option key={item} value={item}>
									{prettyAction(item)}
								</option>
							))}
						</select>
					</ModuleSearchFilterRow>

					{loading ? (
						<div className="p-3">
							<DataTableSkeleton columnCount={7} rowCount={10} />
						</div>
					) : (
						<ModuleTableShell>
							(
							<table className="min-w-full border-collapse text-[15px]">
								<thead className="dark:bg-muted/35 bg-gray-50">
									<tr className="border-b">
										<th className="border-r px-4 py-3 text-left font-semibold">Timestamp</th>
										<th className="border-r px-4 py-3 text-left font-semibold">Actor</th>
										<th className="border-r px-4 py-3 text-left font-semibold">Action</th>
										<th className="border-r px-4 py-3 text-left font-semibold">Module</th>
										<th className="border-r px-4 py-3 text-left font-semibold">Collection</th>
										<th className="border-r px-4 py-3 text-left font-semibold">Description</th>
										<th className="px-4 py-3 text-center font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{records.length === 0 && (
										<tr>
											<td
												colSpan={7}
												className="text-muted-foreground px-4 py-8 text-center text-sm"
											>
												No audit logs found.
											</td>
										</tr>
									)}
									{records.map(row => (
										<tr key={row.id} className="border-b align-top">
											<td className="border-r px-4 py-4">{formatDateTime(row.createdAt)}</td>
											<td className="border-r px-4 py-4">{row.actor}</td>
											<td className="border-r px-4 py-4">
												<span className="bg-primary/15 text-primary rounded-full px-2.5 py-1 text-xs font-semibold">
													{prettyAction(row.action)}
												</span>
											</td>
											<td className="border-r px-4 py-4">{prettyModule(row.moduleKey)}</td>
											<td className="border-r px-4 py-4">{row.collectionKey}</td>
											<td className="text-muted-foreground border-r px-4 py-4 text-sm">
												{row.description || "No description"}
											</td>
											<td className="px-4 py-4 text-center">
												<DataTableRowActions
													row={row}
													onView={target => setSelectedLog(target)}
													onEdit={target => setSelectedLog(target)}
													onDelete={target => setSelectedLog(target)}
												/>
											</td>
										</tr>
									))}
								</tbody>
							</table>
							)
						</ModuleTableShell>
					)}

					<ModulePagination
						page={page}
						totalPages={totalPages}
						onPageChange={setPage}
						pageSize={pageSize}
						onPageSizeChange={size => {
							setPageSize(size)
							setPage(1)
						}}
					/>
					<p className="text-muted-foreground mt-2 text-sm">
						Showing {records.length} of {total} logs
					</p>
				</ModuleSection>
			</div>

			<Dialog open={!!selectedLog} onOpenChange={open => !open && setSelectedLog(null)}>
				<DialogContent className="sm:max-w-2xl">
					<DialogHeader>
						<DialogTitle>Audit Log Details</DialogTitle>
					</DialogHeader>
					{selectedLog && (
						<div className="grid gap-2 text-sm">
							<p>
								<strong>Timestamp:</strong> {formatDateTime(selectedLog.createdAt)}
							</p>
							<p>
								<strong>Actor:</strong> {selectedLog.actor}
							</p>
							<p>
								<strong>Action:</strong> {prettyAction(selectedLog.action)}
							</p>
							<p>
								<strong>Module:</strong> {prettyModule(selectedLog.moduleKey)}
							</p>
							<p>
								<strong>Collection:</strong> {selectedLog.collectionKey}
							</p>
							<p>
								<strong>Description:</strong> {selectedLog.description || "No description"}
							</p>
							<pre className="bg-muted/35 mt-2 max-h-64 overflow-auto rounded-md border p-3 text-xs">
								{JSON.stringify(selectedLog.metadata ?? {}, null, 2)}
							</pre>
						</div>
					)}
				</DialogContent>
			</Dialog>
		</PsmsModulePage>
	)
}
