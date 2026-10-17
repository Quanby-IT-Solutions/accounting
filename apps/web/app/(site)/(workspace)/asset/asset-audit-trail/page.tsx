"use client"

import { useMemo, useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import {
	useAssetAuditTrailQuery,
	useAssetReferencesQuery,
	useAssetsQuery,
	type AssetAuditTrailListInput,
} from "@/features/assets/api/use-assets"
import {
	downloadCsv,
	eventTone,
	formatCount,
	formatDate,
	formatDateTime,
	statusTone,
} from "@/features/assets/lib/asset-formatters"

const INPUT_CLASSNAME =
	"w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground shadow-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"

type AssetAuditTrailEventType = NonNullable<NonNullable<AssetAuditTrailListInput>["eventType"]>

const EVENT_TYPE_OPTIONS: readonly AssetAuditTrailEventType[] = [
	"Acquisition",
	"Issuance",
	"Transfer",
	"Return",
	"Pullout",
	"Disposal",
]

export default function AssetAuditTrailPage() {
	const [assetTagFilter, setAssetTagFilter] = useState("")
	const [eventTypeFilter, setEventTypeFilter] = useState<"" | AssetAuditTrailEventType>("")
	const [userFilter, setUserFilter] = useState("")
	const [search, setSearch] = useState("")
	const [dateFrom, setDateFrom] = useState("")
	const [dateTo, setDateTo] = useState("")

	const assetsQuery = useAssetsQuery()
	const referencesQuery = useAssetReferencesQuery()
	const queryInput = useMemo<AssetAuditTrailListInput>(
		() => ({
			assetTag: assetTagFilter || undefined,
			eventType: eventTypeFilter || undefined,
			userId: userFilter || undefined,
			search: search || undefined,
			dateFrom: dateFrom || undefined,
			dateTo: dateTo || undefined,
		}),
		[assetTagFilter, dateFrom, dateTo, eventTypeFilter, search, userFilter]
	)
	const auditTrailQuery = useAssetAuditTrailQuery(queryInput)

	const assets = assetsQuery.data ?? []
	const users = referencesQuery.data?.users ?? []
	const entries = auditTrailQuery.data ?? []

	const exportCsv = () => {
		downloadCsv(
			"asset-audit-trail.csv",
			[
				"Logged At",
				"Reference",
				"Asset Tag",
				"Event Type",
				"From Status",
				"To Status",
				"Recorded By",
				"From Holder",
				"To Holder",
				"From Office",
				"To Office",
				"Reason",
				"Remarks",
			],
			entries.map(entry => [
				entry.createdAt,
				entry.referenceNo,
				entry.assetTag,
				entry.eventType,
				entry.fromStatus,
				entry.toStatus,
				entry.recordedByName,
				entry.fromHolderName,
				entry.toHolderName,
				entry.fromOfficeName,
				entry.toOfficeName,
				entry.reason,
				entry.remarks,
			])
		)
	}

	return (
		<PsmsModulePage
			title="Asset Audit Trail"
			description="Filter the full accountability log by asset, event, user, or date range for audit-ready traceability."
			headerChildren={
				<button
					type="button"
					onClick={exportCsv}
					className="border-border text-foreground hover:bg-muted rounded-lg border px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60"
					disabled={entries.length === 0}
				>
					Export CSV
				</button>
			}
		>
			<div className="space-y-5">
				<div className="grid gap-4 md:grid-cols-4">
					<div className="border-border bg-card rounded-2xl border p-4 shadow-sm">
						<p className="text-muted-foreground text-sm">Audit entries</p>
						<p className="text-foreground mt-2 text-2xl font-semibold">
							{formatCount(entries.length)}
						</p>
					</div>
					<div className="border-border bg-card rounded-2xl border p-4 shadow-sm">
						<p className="text-muted-foreground text-sm">Tracked assets</p>
						<p className="text-foreground mt-2 text-2xl font-semibold">
							{formatCount(assets.length)}
						</p>
					</div>
					<div className="border-border bg-card rounded-2xl border p-4 shadow-sm">
						<p className="text-muted-foreground text-sm">Event types in view</p>
						<p className="text-foreground mt-2 text-2xl font-semibold">
							{formatCount(new Set(entries.map(entry => entry.eventType)).size)}
						</p>
					</div>
					<div className="border-border bg-card rounded-2xl border p-4 shadow-sm">
						<p className="text-muted-foreground text-sm">Recorded by users</p>
						<p className="text-foreground mt-2 text-2xl font-semibold">
							{formatCount(new Set(entries.map(entry => entry.recordedById)).size)}
						</p>
					</div>
				</div>

				<div className="border-border bg-card rounded-2xl border p-4 shadow-sm">
					<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
						<select
							value={assetTagFilter}
							onChange={event => setAssetTagFilter(event.target.value)}
							className={INPUT_CLASSNAME}
						>
							<option value="">All asset tags</option>
							{assets.map(asset => (
								<option key={asset.id} value={asset.assetTag}>
									{asset.assetTag}
								</option>
							))}
						</select>
						<select
							value={eventTypeFilter}
							onChange={event =>
								setEventTypeFilter(
									event.target.value ? (event.target.value as AssetAuditTrailEventType) : ""
								)
							}
							className={INPUT_CLASSNAME}
						>
							<option value="">All event types</option>
							{EVENT_TYPE_OPTIONS.map(type => (
								<option key={type} value={type}>
									{type}
								</option>
							))}
						</select>
						<select
							value={userFilter}
							onChange={event => setUserFilter(event.target.value)}
							className={INPUT_CLASSNAME}
						>
							<option value="">All recorded-by users</option>
							{users.map(user => (
								<option key={user.id} value={user.id}>
									{user.name}
								</option>
							))}
						</select>
						<input
							type="date"
							value={dateFrom}
							onChange={event => setDateFrom(event.target.value)}
							className={INPUT_CLASSNAME}
						/>
						<input
							type="date"
							value={dateTo}
							onChange={event => setDateTo(event.target.value)}
							className={INPUT_CLASSNAME}
						/>
						<input
							value={search}
							onChange={event => setSearch(event.target.value)}
							placeholder="Search reference, holder, office, or notes"
							className={INPUT_CLASSNAME}
						/>
					</div>
				</div>

				<div className="border-border bg-card rounded-2xl border p-4 shadow-sm">
					<RecordTableViewport className="">
						<table className="divide-border min-w-full divide-y text-sm">
							<thead>
								<tr className="text-muted-foreground text-left text-xs tracking-wide uppercase">
									<th className="px-3 py-3 font-medium">Logged at</th>
									<th className="px-3 py-3 font-medium">Event</th>
									<th className="px-3 py-3 font-medium">Asset</th>
									<th className="px-3 py-3 font-medium">Status flow</th>
									<th className="px-3 py-3 font-medium">Recorded by</th>
									<th className="px-3 py-3 font-medium">Remarks</th>
								</tr>
							</thead>
							<tbody className="divide-border divide-y">
								{entries.map(entry => (
									<tr key={entry.id} className="align-top">
										<td className="text-muted-foreground px-3 py-3">
											<p>{formatDateTime(entry.createdAt)}</p>
											<p className="mt-1 text-xs">Event date {formatDate(entry.eventDate)}</p>
										</td>
										<td className="px-3 py-3">
											<p className="text-foreground font-medium">{entry.referenceNo}</p>
											<span
												className={`mt-1 inline-flex rounded-full px-2 py-1 text-xs font-medium ${eventTone(entry.eventType)}`}
											>
												{entry.eventType}
											</span>
										</td>
										<td className="px-3 py-3">
											<p className="text-foreground font-medium">{entry.assetTag}</p>
											<p className="text-muted-foreground mt-1 text-xs">{entry.assetDescription}</p>
										</td>
										<td className="text-muted-foreground px-3 py-3">
											<span
												className={`inline-flex rounded-full border px-2 py-0.5 text-xs ${statusTone(entry.toStatus)}`}
											>
												{entry.fromStatus} → {entry.toStatus}
											</span>
											<p className="mt-2 text-xs">
												{entry.fromHolderName || entry.fromOfficeName || "Origin n/a"} →{" "}
												{entry.toHolderName || entry.toOfficeName || "Destination n/a"}
											</p>
										</td>
										<td className="text-muted-foreground px-3 py-3">
											{entry.recordedByName || "System"}
										</td>
										<td className="text-muted-foreground px-3 py-3">
											{entry.reason || entry.remarks || "—"}
										</td>
									</tr>
								))}
								{!auditTrailQuery.isLoading && entries.length === 0 ? (
									<tr>
										<td
											colSpan={6}
											className="text-muted-foreground px-3 py-10 text-center text-sm"
										>
											No audit entries match the current filter set.
										</td>
									</tr>
								) : null}
							</tbody>
						</table>
					</RecordTableViewport>
				</div>
			</div>
		</PsmsModulePage>
	)
}
