"use client"

import { useEffect, useMemo, useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import {
	useAssetLifecycleEventsQuery,
	useAssetQuery,
	useAssetsQuery,
} from "@/features/assets/api/use-assets"
import {
	downloadCsv,
	eventTone,
	formatCount,
	formatCurrency,
	formatDate,
	formatDateTime,
	statusTone,
	toPhpNumber,
} from "@/features/assets/lib/asset-formatters"

const INPUT_CLASSNAME =
	"w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground shadow-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"

export default function AssetLifecyclePage() {
	const [selectedAssetTag, setSelectedAssetTag] = useState("")

	const assetsQuery = useAssetsQuery()
	const assets = assetsQuery.data ?? []

	useEffect(() => {
		const firstAsset = assets[0]
		if (!selectedAssetTag && firstAsset) {
			setSelectedAssetTag(firstAsset.assetTag)
		}
	}, [assets, selectedAssetTag])

	const selectedAssetQuery = useAssetQuery(selectedAssetTag, selectedAssetTag.length > 0)
	const lifecycleQuery = useAssetLifecycleEventsQuery(
		selectedAssetTag ? { assetTag: selectedAssetTag } : undefined,
		selectedAssetTag.length > 0
	)

	const selectedAsset = selectedAssetQuery.data
	const events = useMemo(() => {
		return [...(lifecycleQuery.data ?? [])].sort(
			(left, right) =>
				left.eventDate.localeCompare(right.eventDate) ||
				left.createdAt.localeCompare(right.createdAt)
		)
	}, [lifecycleQuery.data])

	const activeAssets = assets.filter(asset => asset.status !== "Disposed").length
	const totalBookValue = assets.reduce((sum, asset) => sum + toPhpNumber(asset.bookValue), 0)

	const exportTimeline = () => {
		if (!selectedAsset) return
		downloadCsv(
			`${selectedAsset.assetTag.toLowerCase()}-lifecycle.csv`,
			[
				"Reference",
				"Event Date",
				"Event Type",
				"From Status",
				"To Status",
				"From Holder",
				"To Holder",
				"From Office",
				"To Office",
				"Recorded By",
				"Reason",
				"Remarks",
			],
			events.map(event => [
				event.referenceNo,
				event.eventDate,
				event.eventType,
				event.fromStatus,
				event.toStatus,
				event.fromHolderName,
				event.toHolderName,
				event.fromOfficeName,
				event.toOfficeName,
				event.recordedByName,
				event.reason,
				event.remarks,
			])
		)
	}

	return (
		<PsmsModulePage
			title="Asset Lifecycle"
			description="Trace each asset from acquisition through final disposition, one accountable hop at a time."
			headerChildren={
				<button
					type="button"
					onClick={exportTimeline}
					className="border-border text-foreground hover:bg-muted rounded-lg border px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60"
					disabled={!selectedAsset || events.length === 0}
				>
					Export timeline
				</button>
			}
		>
			<div className="space-y-5">
				<div className="grid gap-4 md:grid-cols-4">
					<div className="border-border bg-card rounded-2xl border p-4 shadow-sm">
						<p className="text-muted-foreground text-sm">Tracked assets</p>
						<p className="text-foreground mt-2 text-2xl font-semibold">
							{formatCount(assets.length)}
						</p>
					</div>
					<div className="border-border bg-card rounded-2xl border p-4 shadow-sm">
						<p className="text-muted-foreground text-sm">Active assets</p>
						<p className="mt-2 text-2xl font-semibold text-emerald-700 dark:text-emerald-300">
							{formatCount(activeAssets)}
						</p>
					</div>
					<div className="border-border bg-card rounded-2xl border p-4 shadow-sm">
						<p className="text-muted-foreground text-sm">Current portfolio value</p>
						<p className="text-foreground mt-2 text-2xl font-semibold">
							{formatCurrency(totalBookValue)}
						</p>
					</div>
					<div className="border-border bg-card rounded-2xl border p-4 shadow-sm">
						<p className="text-muted-foreground text-sm">Timeline entries</p>
						<p className="text-foreground mt-2 text-2xl font-semibold">
							{formatCount(events.length)}
						</p>
					</div>
				</div>

				<div className="border-border bg-card rounded-2xl border p-4 shadow-sm">
					<div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
						<div className="w-full max-w-xl">
							<label className="space-y-2 text-sm">
								<span className="text-foreground font-medium">Select asset</span>
								<select
									value={selectedAssetTag}
									onChange={event => setSelectedAssetTag(event.target.value)}
									className={INPUT_CLASSNAME}
								>
									<option value="">Choose an asset</option>
									{assets.map(asset => (
										<option key={asset.id} value={asset.assetTag}>
											{asset.assetTag} · {asset.description}
										</option>
									))}
								</select>
							</label>
						</div>

						{selectedAsset ? (
							<div className="border-border bg-muted/25 text-muted-foreground grid gap-3 rounded-2xl border p-4 text-sm md:grid-cols-2 xl:min-w-md">
								<div>
									<p className="text-foreground font-medium">{selectedAsset.assetTag}</p>
									<p className="mt-1">{selectedAsset.description}</p>
									<p className="mt-2 text-xs">Classification: {selectedAsset.classification}</p>
								</div>
								<div>
									<p>
										Status:{" "}
										<span
											className={`inline-flex rounded-full border px-2 py-0.5 text-xs ${statusTone(selectedAsset.status)}`}
										>
											{selectedAsset.status}
										</span>
									</p>
									<p className="mt-2">Holder: {selectedAsset.currentHolderName || "Unassigned"}</p>
									<p className="mt-1">Office: {selectedAsset.currentOfficeName || "Unassigned"}</p>
									<p className="mt-1">Book value: {formatCurrency(selectedAsset.bookValue)}</p>
								</div>
							</div>
						) : null}
					</div>
				</div>

				<div className="space-y-4">
					{events.map((event, index) => (
						<div
							key={event.id}
							className="border-border bg-card relative rounded-2xl border p-5 shadow-sm"
						>
							{index < events.length - 1 ? (
								<div className="bg-border absolute top-full left-8 h-4 w-px" />
							) : null}
							<div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
								<div className="flex items-start gap-4">
									<div
										className={`mt-1 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${eventTone(event.eventType)}`}
									>
										<span className="text-sm font-semibold">{index + 1}</span>
									</div>
									<div>
										<div className="flex flex-wrap items-center gap-2">
											<p className="text-foreground text-base font-semibold">{event.eventType}</p>
											<span
												className={`inline-flex rounded-full border px-2 py-0.5 text-xs ${statusTone(event.toStatus)}`}
											>
												{event.fromStatus} → {event.toStatus}
											</span>
										</div>
										<p className="text-muted-foreground mt-1 text-sm">
											Reference {event.referenceNo}
										</p>
										<p className="text-muted-foreground mt-3 text-sm">
											{event.fromHolderName || event.fromOfficeName
												? `${event.fromHolderName || "Unassigned"} · ${event.fromOfficeName || "Unassigned"}`
												: "No previous assignment"}
											<span className="mx-2">→</span>
											{event.toHolderName || "—"}{" "}
											{event.toOfficeName ? `· ${event.toOfficeName}` : ""}
										</p>
										{event.reason || event.remarks ? (
											<p className="text-foreground mt-3 text-sm">
												{event.reason || event.remarks}
											</p>
										) : null}
									</div>
								</div>
								<div className="text-muted-foreground text-sm md:text-right">
									<p>{formatDate(event.eventDate)}</p>
									<p className="mt-1 text-xs">Logged {formatDateTime(event.createdAt)}</p>
									<p className="mt-3">Recorded by {event.recordedByName || "System"}</p>
									{event.expectedReturnDate ? (
										<p className="mt-1 text-xs">
											Expected return {formatDate(event.expectedReturnDate)}
										</p>
									) : null}
								</div>
							</div>
						</div>
					))}
					{!lifecycleQuery.isLoading && selectedAssetTag && events.length === 0 ? (
						<div className="border-border bg-card text-muted-foreground rounded-2xl border border-dashed px-4 py-10 text-center text-sm">
							No lifecycle events have been recorded for this asset yet.
						</div>
					) : null}
				</div>
			</div>
		</PsmsModulePage>
	)
}
