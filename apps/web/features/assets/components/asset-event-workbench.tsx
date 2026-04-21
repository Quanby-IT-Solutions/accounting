"use client"

import { useMemo, useState, type FormEvent } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"

import {
	useAssetLifecycleEventsQuery,
	useAssetReferencesQuery,
	useAssetsQuery,
	useCreateAssetLifecycleEventMutation,
	type CreateAssetLifecycleEventInput,
} from "../api/use-assets"
import {
	eventTone,
	formatCount,
	formatDate,
	formatDateTime,
	pickDefaultRecordedById,
	statusTone,
	todayDateInput,
} from "../lib/asset-formatters"
import { AssetModal } from "./asset-modal"

type AssetEventMode = CreateAssetLifecycleEventInput["eventType"]

type AssetEventWorkbenchProps = {
	mode: AssetEventMode
	title: string
	description: string
}

type EventFormState = {
	assetTag: string
	eventDate: string
	toHolderId: string
	toOfficeId: string
	recordedById: string
	reason: string
	condition: string
	expectedReturnDate: string
	remarks: string
}

const INPUT_CLASSNAME =
	"w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground shadow-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"

const MODE_LABELS: Record<
	AssetEventMode,
	{
		button: string
		empty: string
		highlight: string
		reasonLabel: string
		showHolder: boolean
		showOffice: boolean
		showCondition: boolean
		showExpectedReturnDate: boolean
	}
> = {
	Issuance: {
		button: "Record issuance",
		empty: "No issuance events recorded yet.",
		highlight: "Move acquired assets into accountable use.",
		reasonLabel: "Issuance notes",
		showHolder: true,
		showOffice: true,
		showCondition: true,
		showExpectedReturnDate: false,
	},
	Transfer: {
		button: "Record transfer",
		empty: "No transfers logged yet.",
		highlight: "Reassign custody without losing the accountability chain.",
		reasonLabel: "Transfer reason",
		showHolder: true,
		showOffice: true,
		showCondition: false,
		showExpectedReturnDate: false,
	},
	Return: {
		button: "Record return",
		empty: "No return events recorded yet.",
		highlight: "Capture returns back to the custodial office with condition notes.",
		reasonLabel: "Return notes",
		showHolder: false,
		showOffice: true,
		showCondition: true,
		showExpectedReturnDate: false,
	},
	Pullout: {
		button: "Record pullout",
		empty: "No pullout events recorded yet.",
		highlight: "Document temporary pullouts for repair, audit, or reassessment.",
		reasonLabel: "Pullout reason",
		showHolder: false,
		showOffice: true,
		showCondition: true,
		showExpectedReturnDate: true,
	},
	Acquisition: {
		button: "Record acquisition",
		empty: "Acquisitions are created from the acquisition workbench.",
		highlight: "Initial acquisition entries are managed elsewhere.",
		reasonLabel: "Notes",
		showHolder: false,
		showOffice: false,
		showCondition: false,
		showExpectedReturnDate: false,
	},
	Disposal: {
		button: "Record disposal",
		empty: "Disposals are captured in the disposal workbench.",
		highlight: "Final disposal documentation lives in the disposal page.",
		reasonLabel: "Notes",
		showHolder: false,
		showOffice: false,
		showCondition: false,
		showExpectedReturnDate: false,
	},
}

function initialForm(users: Array<{ id: string; role: string }>): EventFormState {
	return {
		assetTag: "",
		eventDate: todayDateInput(),
		toHolderId: "",
		toOfficeId: "",
		recordedById: pickDefaultRecordedById(users),
		reason: "",
		condition: "",
		expectedReturnDate: "",
		remarks: "",
	}
}

function getAllowedSourceStatuses(mode: AssetEventMode) {
	switch (mode) {
		case "Issuance":
			return ["Acquired", "Returned"]
		case "Transfer":
			return ["Issued"]
		case "Return":
			return ["Issued", "Transferred", "PulledOut"]
		case "Pullout":
			return ["Issued", "Transferred", "Returned"]
		default:
			return []
	}
}

function getErrorMessage(error: unknown) {
	if (error && typeof error === "object" && "message" in error) {
		const message = (error as { message?: string }).message
		if (typeof message === "string" && message.trim().length > 0) return message
	}
	return "The lifecycle event could not be saved."
}

export function AssetEventWorkbench({ mode, title, description }: AssetEventWorkbenchProps) {
	const [isModalOpen, setIsModalOpen] = useState(false)
	const [search, setSearch] = useState("")
	const [form, setForm] = useState<EventFormState>({
		assetTag: "",
		eventDate: todayDateInput(),
		toHolderId: "",
		toOfficeId: "",
		recordedById: "",
		reason: "",
		condition: "",
		expectedReturnDate: "",
		remarks: "",
	})

	const labels = MODE_LABELS[mode]
	const referencesQuery = useAssetReferencesQuery()
	const assetsQuery = useAssetsQuery()
	const eventsQuery = useAssetLifecycleEventsQuery(
		mode === "Acquisition" || mode === "Disposal" ? undefined : { eventType: mode }
	)
	const createMutation = useCreateAssetLifecycleEventMutation()

	const references = referencesQuery.data
	const users = references?.users ?? []
	const offices = references?.offices ?? []
	const assets = assetsQuery.data ?? []
	const allowedStatuses = getAllowedSourceStatuses(mode)

	const eligibleAssets = useMemo(() => {
		return assets.filter(asset => allowedStatuses.includes(asset.status))
	}, [allowedStatuses, assets])

	const displayedEvents = useMemo(() => {
		return [...(eventsQuery.data ?? [])]
			.sort(
				(left, right) =>
					right.eventDate.localeCompare(left.eventDate) ||
					right.createdAt.localeCompare(left.createdAt)
			)
			.filter(event => {
				if (!search.trim()) return true
				const needle = search.trim().toLowerCase()
				return [
					event.assetTag,
					event.assetDescription,
					event.referenceNo,
					event.recordedByName,
					event.fromHolderName,
					event.toHolderName,
					event.fromOfficeName,
					event.toOfficeName,
					event.reason,
					event.remarks,
				]
					.join(" ")
					.toLowerCase()
					.includes(needle)
			})
	}, [eventsQuery.data, search])

	const impactedAssetCount = new Set(displayedEvents.map(event => event.assetTag)).size
	const selectedAsset = eligibleAssets.find(asset => asset.assetTag === form.assetTag)

	const openModal = () => {
		const defaults = initialForm(users)
		setForm({
			...defaults,
			assetTag: eligibleAssets[0]?.assetTag ?? "",
			toOfficeId: offices[0]?.id ?? "",
		})
		setIsModalOpen(true)
	}

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault()
		await createMutation.mutateAsync({
			assetTag: form.assetTag,
			eventType: mode,
			eventDate: form.eventDate,
			toHolderId: labels.showHolder ? form.toHolderId || undefined : undefined,
			toOfficeId: labels.showOffice ? form.toOfficeId || undefined : undefined,
			recordedById: form.recordedById || undefined,
			reason: form.reason || undefined,
			condition: labels.showCondition ? form.condition || undefined : undefined,
			expectedReturnDate: labels.showExpectedReturnDate
				? form.expectedReturnDate || undefined
				: undefined,
			remarks: form.remarks || undefined,
		})
		setIsModalOpen(false)
	}

	return (
		<PsmsModulePage
			title={title}
			description={description}
			headerChildren={
				mode === "Acquisition" || mode === "Disposal" ? null : (
					<button
						type="button"
						onClick={openModal}
						className="bg-primary text-primary-foreground rounded-lg px-4 py-2 text-sm font-medium shadow-sm transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-60"
						disabled={eligibleAssets.length === 0 || referencesQuery.isLoading}
					>
						+ {labels.button}
					</button>
				)
			}
		>
			<div className="space-y-5">
				<div className="grid gap-4 md:grid-cols-3">
					<div className="border-border bg-card rounded-2xl border p-4 shadow-sm">
						<p className="text-muted-foreground text-sm">Eligible assets</p>
						<p className="text-foreground mt-2 text-2xl font-semibold">
							{formatCount(eligibleAssets.length)}
						</p>
						<p className="text-muted-foreground mt-1 text-xs">{labels.highlight}</p>
					</div>
					<div className="border-border bg-card rounded-2xl border p-4 shadow-sm">
						<p className="text-muted-foreground text-sm">Events shown</p>
						<p className="text-foreground mt-2 text-2xl font-semibold">
							{formatCount(displayedEvents.length)}
						</p>
						<p className="text-muted-foreground mt-1 text-xs">
							Filtered to the {mode.toLowerCase()} stream.
						</p>
					</div>
					<div className="border-border bg-card rounded-2xl border p-4 shadow-sm">
						<p className="text-muted-foreground text-sm">Assets impacted</p>
						<p className="text-foreground mt-2 text-2xl font-semibold">
							{formatCount(impactedAssetCount)}
						</p>
						<p className="text-muted-foreground mt-1 text-xs">
							Each event keeps the accountability chain intact.
						</p>
					</div>
				</div>

				<div className="border-border bg-card rounded-2xl border p-4 shadow-sm">
					<div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
						<input
							value={search}
							onChange={event => setSearch(event.target.value)}
							placeholder={`Search ${mode.toLowerCase()} history by asset, reference, custodian, or notes`}
							className={INPUT_CLASSNAME}
						/>
						<div className="text-muted-foreground text-sm">
							{eventsQuery.isLoading
								? "Loading lifecycle events…"
								: `${formatCount(displayedEvents.length)} records`}
						</div>
					</div>

					<div className="mt-4 overflow-x-auto">
						<table className="divide-border min-w-full divide-y text-sm">
							<thead>
								<tr className="text-muted-foreground text-left text-xs uppercase tracking-wide">
									<th className="px-3 py-3 font-medium">Reference</th>
									<th className="px-3 py-3 font-medium">Asset</th>
									<th className="px-3 py-3 font-medium">Movement</th>
									<th className="px-3 py-3 font-medium">When</th>
									<th className="px-3 py-3 font-medium">Recorded by</th>
									<th className="px-3 py-3 font-medium">Remarks</th>
								</tr>
							</thead>
							<tbody className="divide-border divide-y">
								{displayedEvents.map(event => (
									<tr key={event.id} className="align-top">
										<td className="px-3 py-3">
											<p className="text-foreground font-medium">{event.referenceNo}</p>
											<span
												className={`mt-1 inline-flex rounded-full px-2 py-1 text-xs font-medium ${eventTone(event.eventType)}`}
											>
												{event.eventType}
											</span>
										</td>
										<td className="px-3 py-3">
											<p className="text-foreground font-medium">{event.assetTag}</p>
											<p className="text-muted-foreground mt-1 text-xs">{event.assetDescription}</p>
										</td>
										<td className="text-muted-foreground px-3 py-3">
											<p>
												{event.fromHolderName || event.fromOfficeName
													? `${event.fromHolderName || "Unassigned"} · ${event.fromOfficeName || "Unassigned"}`
													: "Origin not set"}
											</p>
											<p className="text-foreground mt-1 text-xs">
												→ {event.toHolderName || "—"}{" "}
												{event.toOfficeName ? `· ${event.toOfficeName}` : ""}
											</p>
											<p className="mt-2">
												<span
													className={`inline-flex rounded-full border px-2 py-0.5 text-xs ${statusTone(event.toStatus)}`}
												>
													{event.fromStatus} → {event.toStatus}
												</span>
											</p>
										</td>
										<td className="text-muted-foreground px-3 py-3">
											<p>{formatDate(event.eventDate)}</p>
											<p className="mt-1 text-xs">Logged {formatDateTime(event.createdAt)}</p>
										</td>
										<td className="text-muted-foreground px-3 py-3">
											{event.recordedByName || "System"}
										</td>
										<td className="text-muted-foreground px-3 py-3">
											<p>{event.reason || event.remarks || "—"}</p>
											{event.condition ? (
												<p className="mt-1 text-xs">Condition: {event.condition}</p>
											) : null}
											{event.expectedReturnDate ? (
												<p className="mt-1 text-xs">
													Expected return: {formatDate(event.expectedReturnDate)}
												</p>
											) : null}
										</td>
									</tr>
								))}
								{!eventsQuery.isLoading && displayedEvents.length === 0 ? (
									<tr>
										<td
											colSpan={6}
											className="text-muted-foreground px-3 py-10 text-center text-sm"
										>
											{labels.empty}
										</td>
									</tr>
								) : null}
							</tbody>
						</table>
					</div>
				</div>
			</div>

			<AssetModal
				open={isModalOpen}
				title={labels.button}
				description="Lifecycle events update asset custody and status in one write. Nice and traceable."
				onClose={() => setIsModalOpen(false)}
				footer={
					<div className="flex items-center justify-end gap-3">
						<button
							type="button"
							onClick={() => setIsModalOpen(false)}
							className="border-border text-foreground hover:bg-muted rounded-lg border px-4 py-2 text-sm transition"
						>
							Cancel
						</button>
						<button
							type="submit"
							form={`asset-event-form-${mode}`}
							className="bg-primary text-primary-foreground rounded-lg px-4 py-2 text-sm font-medium transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-60"
							disabled={createMutation.isPending}
						>
							{createMutation.isPending ? "Saving…" : labels.button}
						</button>
					</div>
				}
			>
				<form id={`asset-event-form-${mode}`} onSubmit={handleSubmit} className="space-y-5">
					<div className="grid gap-4 md:grid-cols-2">
						<label className="space-y-2 text-sm">
							<span className="text-foreground font-medium">Asset</span>
							<select
								required
								value={form.assetTag}
								onChange={event =>
									setForm(current => ({ ...current, assetTag: event.target.value }))
								}
								className={INPUT_CLASSNAME}
							>
								<option value="">Select asset</option>
								{eligibleAssets.map(asset => (
									<option key={asset.id} value={asset.assetTag}>
										{asset.assetTag} · {asset.description}
									</option>
								))}
							</select>
						</label>
						<label className="space-y-2 text-sm">
							<span className="text-foreground font-medium">Event date</span>
							<input
								type="date"
								required
								value={form.eventDate}
								onChange={event =>
									setForm(current => ({ ...current, eventDate: event.target.value }))
								}
								className={INPUT_CLASSNAME}
							/>
						</label>
					</div>

					{selectedAsset ? (
						<div className="border-border bg-muted/30 text-muted-foreground rounded-xl border p-4 text-sm">
							<p className="text-foreground font-medium">Current state: {selectedAsset.status}</p>
							<p className="mt-1">
								Holder: {selectedAsset.currentHolderName || "Unassigned"} · Office:{" "}
								{selectedAsset.currentOfficeName || "Unassigned"}
							</p>
						</div>
					) : null}

					<div className="grid gap-4 md:grid-cols-2">
						{labels.showHolder ? (
							<label className="space-y-2 text-sm">
								<span className="text-foreground font-medium">Receiving holder</span>
								<select
									value={form.toHolderId}
									onChange={event =>
										setForm(current => ({ ...current, toHolderId: event.target.value }))
									}
									className={INPUT_CLASSNAME}
								>
									<option value="">Select person</option>
									{users.map(user => (
										<option key={user.id} value={user.id}>
											{user.name} · {user.role}
										</option>
									))}
								</select>
							</label>
						) : null}
						{labels.showOffice ? (
							<label className="space-y-2 text-sm">
								<span className="text-foreground font-medium">Receiving office</span>
								<select
									value={form.toOfficeId}
									onChange={event =>
										setForm(current => ({ ...current, toOfficeId: event.target.value }))
									}
									className={INPUT_CLASSNAME}
								>
									<option value="">Select office</option>
									{offices.map(office => (
										<option key={office.id} value={office.id}>
											{office.name}
										</option>
									))}
								</select>
							</label>
						) : null}
						<label className="space-y-2 text-sm">
							<span className="text-foreground font-medium">Recorded by</span>
							<select
								value={form.recordedById}
								onChange={event =>
									setForm(current => ({ ...current, recordedById: event.target.value }))
								}
								className={INPUT_CLASSNAME}
							>
								<option value="">System</option>
								{users.map(user => (
									<option key={user.id} value={user.id}>
										{user.name} · {user.role}
									</option>
								))}
							</select>
						</label>
						{labels.showExpectedReturnDate ? (
							<label className="space-y-2 text-sm">
								<span className="text-foreground font-medium">Expected return date</span>
								<input
									type="date"
									value={form.expectedReturnDate}
									onChange={event =>
										setForm(current => ({ ...current, expectedReturnDate: event.target.value }))
									}
									className={INPUT_CLASSNAME}
								/>
							</label>
						) : null}
					</div>

					{labels.showCondition ? (
						<label className="block space-y-2 text-sm">
							<span className="text-foreground font-medium">Condition</span>
							<input
								value={form.condition}
								onChange={event =>
									setForm(current => ({ ...current, condition: event.target.value }))
								}
								className={INPUT_CLASSNAME}
								placeholder="Good working condition"
							/>
						</label>
					) : null}

					<label className="block space-y-2 text-sm">
						<span className="text-foreground font-medium">{labels.reasonLabel}</span>
						<textarea
							rows={4}
							value={form.reason}
							onChange={event => setForm(current => ({ ...current, reason: event.target.value }))}
							className={INPUT_CLASSNAME}
							placeholder="Document why this movement is being recorded"
						/>
					</label>

					<label className="block space-y-2 text-sm">
						<span className="text-foreground font-medium">Remarks</span>
						<textarea
							rows={3}
							value={form.remarks}
							onChange={event => setForm(current => ({ ...current, remarks: event.target.value }))}
							className={INPUT_CLASSNAME}
							placeholder="Optional accountability notes"
						/>
					</label>

					{createMutation.error ? (
						<div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
							{getErrorMessage(createMutation.error)}
						</div>
					) : null}
				</form>
			</AssetModal>
		</PsmsModulePage>
	)
}
