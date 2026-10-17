"use client"

import { useMemo, useState, type FormEvent } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import {
	useAssetReferencesQuery,
	useAssetsQuery,
	useCreateAssetMutation,
} from "@/features/assets/api/use-assets"
import { AssetModal } from "@/features/assets/components/asset-modal"
import {
	formatCount,
	formatCurrency,
	formatDate,
	pickDefaultOfficeId,
	pickDefaultRecordedById,
	statusTone,
	todayDateInput,
	toPhpNumber,
} from "@/features/assets/lib/asset-formatters"

type AcquisitionFormState = {
	assetTag: string
	description: string
	classification: string
	acquisitionDate: string
	acquisitionCost: string
	usefulLifeMonths: string
	linkedDrNo: string
	createdById: string
	currentOfficeId: string
	remarks: string
}

const FORM_INPUT_CLASSNAME =
	"w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground shadow-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"

function emptyForm(): AcquisitionFormState {
	return {
		assetTag: "",
		description: "",
		classification: "",
		acquisitionDate: todayDateInput(),
		acquisitionCost: "",
		usefulLifeMonths: "60",
		linkedDrNo: "",
		createdById: "",
		currentOfficeId: "",
		remarks: "",
	}
}

function getErrorMessage(error: unknown) {
	if (error && typeof error === "object" && "message" in error) {
		const message = (error as { message?: string }).message
		if (typeof message === "string" && message.trim().length > 0) return message
	}
	return "Something went sideways while saving the asset."
}

export default function AssetAcquisitionPage() {
	const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
	const [search, setSearch] = useState("")
	const [classificationFilter, setClassificationFilter] = useState("all")
	const [form, setForm] = useState<AcquisitionFormState>(emptyForm)

	const referencesQuery = useAssetReferencesQuery()
	const assetsQuery = useAssetsQuery()
	const createAssetMutation = useCreateAssetMutation()

	const assets = assetsQuery.data ?? []
	const references = referencesQuery.data

	const filteredAssets = useMemo(() => {
		return [...assets]
			.sort((left, right) => right.acquisitionDate.localeCompare(left.acquisitionDate))
			.filter(asset => {
				if (classificationFilter !== "all" && asset.classification !== classificationFilter) {
					return false
				}

				if (!search.trim()) return true
				const needle = search.trim().toLowerCase()
				return [
					asset.assetTag,
					asset.description,
					asset.classification,
					asset.linkedDrNo,
					asset.latestEvent?.referenceNo ?? "",
					asset.currentHolderName,
					asset.currentOfficeName,
				]
					.join(" ")
					.toLowerCase()
					.includes(needle)
			})
	}, [assets, classificationFilter, search])

	const portfolioBookValue = useMemo(
		() => filteredAssets.reduce((sum, asset) => sum + toPhpNumber(asset.bookValue), 0),
		[filteredAssets]
	)

	const statusCounts = useMemo(() => {
		return filteredAssets.reduce(
			(accumulator, asset) => {
				accumulator.total += 1
				if (asset.status === "Acquired") accumulator.acquired += 1
				if (asset.status === "Issued") accumulator.issued += 1
				if (asset.status === "Disposed") accumulator.disposed += 1
				return accumulator
			},
			{ total: 0, acquired: 0, issued: 0, disposed: 0 }
		)
	}, [filteredAssets])

	const openCreateModal = () => {
		setForm({
			...emptyForm(),
			classification: references?.classifications[0] ?? "Furniture & Fixtures",
			createdById: pickDefaultRecordedById(references?.users ?? []),
			currentOfficeId: pickDefaultOfficeId(references?.offices ?? []),
		})
		setIsCreateModalOpen(true)
	}

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault()
		await createAssetMutation.mutateAsync({
			assetTag: form.assetTag.trim(),
			description: form.description.trim(),
			classification: form.classification.trim(),
			acquisitionDate: form.acquisitionDate,
			acquisitionCost: form.acquisitionCost,
			usefulLifeMonths: Number(form.usefulLifeMonths),
			linkedDrNo: form.linkedDrNo || undefined,
			createdById: form.createdById || undefined,
			currentOfficeId: form.currentOfficeId || undefined,
			remarks: form.remarks || undefined,
		})
		setIsCreateModalOpen(false)
	}

	return (
		<PsmsModulePage
			title="Asset Acquisition"
			description="Capture new assets from acquisition through depreciation-ready onboarding."
			headerChildren={
				<button
					type="button"
					onClick={openCreateModal}
					className="bg-primary text-primary-foreground rounded-lg px-4 py-2 text-sm font-medium shadow-sm transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-60"
					disabled={referencesQuery.isLoading}
				>
					+ New acquisition
				</button>
			}
		>
			<div className="space-y-5">
				<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
					<div className="border-border bg-card rounded-2xl border p-4 shadow-sm">
						<p className="text-muted-foreground text-sm">Assets in view</p>
						<p className="text-foreground mt-2 text-2xl font-semibold">
							{formatCount(statusCounts.total)}
						</p>
						<p className="text-muted-foreground mt-1 text-xs">
							Filtered by your current search and classification.
						</p>
					</div>
					<div className="border-border bg-card rounded-2xl border p-4 shadow-sm">
						<p className="text-muted-foreground text-sm">Still acquired</p>
						<p className="mt-2 text-2xl font-semibold text-sky-700 dark:text-sky-300">
							{formatCount(statusCounts.acquired)}
						</p>
						<p className="text-muted-foreground mt-1 text-xs">
							Freshly recorded and ready for issuance.
						</p>
					</div>
					<div className="border-border bg-card rounded-2xl border p-4 shadow-sm">
						<p className="text-muted-foreground text-sm">Currently issued</p>
						<p className="mt-2 text-2xl font-semibold text-emerald-700 dark:text-emerald-300">
							{formatCount(statusCounts.issued)}
						</p>
						<p className="text-muted-foreground mt-1 text-xs">
							Assets already assigned to people or offices.
						</p>
					</div>
					<div className="border-border bg-card rounded-2xl border p-4 shadow-sm">
						<p className="text-muted-foreground text-sm">Portfolio book value</p>
						<p className="text-foreground mt-2 text-2xl font-semibold">
							{formatCurrency(portfolioBookValue)}
						</p>
						<p className="text-muted-foreground mt-1 text-xs">
							Calculated from remaining depreciable value.
						</p>
					</div>
				</div>

				<div className="border-border bg-card rounded-2xl border p-4 shadow-sm">
					<div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
						<div className="flex flex-1 flex-col gap-3 md:flex-row">
							<input
								value={search}
								onChange={event => setSearch(event.target.value)}
								placeholder="Search by asset tag, description, reference, DR no., holder, or office"
								className={FORM_INPUT_CLASSNAME}
							/>
							<select
								value={classificationFilter}
								onChange={event => setClassificationFilter(event.target.value)}
								className={FORM_INPUT_CLASSNAME}
							>
								<option value="all">All classifications</option>
								{(references?.classifications ?? []).map(classification => (
									<option key={classification} value={classification}>
										{classification}
									</option>
								))}
							</select>
						</div>
						<div className="text-muted-foreground text-sm">
							{assetsQuery.isLoading
								? "Loading assets…"
								: `${formatCount(filteredAssets.length)} asset records`}
						</div>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="divide-border min-w-full divide-y text-sm">
							<thead>
								<tr className="text-muted-foreground text-left text-xs tracking-wide uppercase">
									<th className="px-3 py-3 font-medium">Asset tag</th>
									<th className="px-3 py-3 font-medium">Description</th>
									<th className="px-3 py-3 font-medium">Classification</th>
									<th className="px-3 py-3 font-medium">Acquired</th>
									<th className="px-3 py-3 font-medium">Linked DR</th>
									<th className="px-3 py-3 text-right font-medium">Cost</th>
									<th className="px-3 py-3 text-right font-medium">Book value</th>
									<th className="px-3 py-3 font-medium">Status</th>
								</tr>
							</thead>
							<tbody className="divide-border divide-y">
								{filteredAssets.map(asset => (
									<tr key={asset.id} className="align-top">
										<td className="text-foreground px-3 py-3 font-medium">{asset.assetTag}</td>
										<td className="px-3 py-3">
											<p className="text-foreground font-medium">{asset.description}</p>
											<p className="text-muted-foreground mt-1 text-xs">
												Holder: {asset.currentHolderName || "Unassigned"} · Office:{" "}
												{asset.currentOfficeName || "Unassigned"}
											</p>
										</td>
										<td className="text-muted-foreground px-3 py-3">{asset.classification}</td>
										<td className="text-muted-foreground px-3 py-3">
											{formatDate(asset.acquisitionDate)}
										</td>
										<td className="text-muted-foreground px-3 py-3">{asset.linkedDrNo || "—"}</td>
										<td className="text-foreground px-3 py-3 text-right">
											{formatCurrency(asset.acquisitionCost)}
										</td>
										<td className="text-foreground px-3 py-3 text-right">
											{formatCurrency(asset.bookValue)}
										</td>
										<td className="px-3 py-3">
											<span
												className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-medium ${statusTone(asset.status)}`}
											>
												{asset.status}
											</span>
										</td>
									</tr>
								))}
								{!assetsQuery.isLoading && filteredAssets.length === 0 ? (
									<tr>
										<td
											colSpan={8}
											className="text-muted-foreground px-3 py-10 text-center text-sm"
										>
											No asset acquisitions match the current filters yet.
										</td>
									</tr>
								) : null}
							</tbody>
						</table>
					</RecordTableViewport>
				</div>
			</div>

			<AssetModal
				open={isCreateModalOpen}
				title="Record asset acquisition"
				description="Add a newly acquired asset and automatically prepare its depreciation schedule."
				onClose={() => setIsCreateModalOpen(false)}
				footer={
					<div className="flex items-center justify-end gap-3">
						<button
							type="button"
							onClick={() => setIsCreateModalOpen(false)}
							className="border-border text-foreground hover:bg-muted rounded-lg border px-4 py-2 text-sm transition"
						>
							Cancel
						</button>
						<button
							type="submit"
							form="asset-acquisition-form"
							className="bg-primary text-primary-foreground rounded-lg px-4 py-2 text-sm font-medium transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-60"
							disabled={createAssetMutation.isPending}
						>
							{createAssetMutation.isPending ? "Saving…" : "Save acquisition"}
						</button>
					</div>
				}
			>
				<form id="asset-acquisition-form" onSubmit={handleSubmit} className="space-y-5">
					<div className="grid gap-4 md:grid-cols-2">
						<label className="space-y-2 text-sm">
							<span className="text-foreground font-medium">Asset tag</span>
							<input
								required
								value={form.assetTag}
								onChange={event =>
									setForm(current => ({ ...current, assetTag: event.target.value }))
								}
								className={FORM_INPUT_CLASSNAME}
								placeholder="PPE-2026-001"
							/>
						</label>
						<label className="space-y-2 text-sm">
							<span className="text-foreground font-medium">Classification</span>
							<select
								required
								value={form.classification}
								onChange={event =>
									setForm(current => ({ ...current, classification: event.target.value }))
								}
								className={FORM_INPUT_CLASSNAME}
							>
								{(references?.classifications ?? ["Furniture & Fixtures"]).map(classification => (
									<option key={classification} value={classification}>
										{classification}
									</option>
								))}
							</select>
						</label>
					</div>

					<label className="block space-y-2 text-sm">
						<span className="text-foreground font-medium">Description</span>
						<input
							required
							value={form.description}
							onChange={event =>
								setForm(current => ({ ...current, description: event.target.value }))
							}
							className={FORM_INPUT_CLASSNAME}
							placeholder="Executive office ergonomic workstation"
						/>
					</label>

					<div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
						<label className="space-y-2 text-sm">
							<span className="text-foreground font-medium">Acquisition date</span>
							<input
								type="date"
								required
								value={form.acquisitionDate}
								onChange={event =>
									setForm(current => ({ ...current, acquisitionDate: event.target.value }))
								}
								className={FORM_INPUT_CLASSNAME}
							/>
						</label>
						<label className="space-y-2 text-sm">
							<span className="text-foreground font-medium">Acquisition cost</span>
							<input
								required
								inputMode="decimal"
								value={form.acquisitionCost}
								onChange={event =>
									setForm(current => ({ ...current, acquisitionCost: event.target.value }))
								}
								className={FORM_INPUT_CLASSNAME}
								placeholder="150000.00"
							/>
						</label>
						<label className="space-y-2 text-sm">
							<span className="text-foreground font-medium">Useful life (months)</span>
							<input
								required
								type="number"
								min={1}
								value={form.usefulLifeMonths}
								onChange={event =>
									setForm(current => ({ ...current, usefulLifeMonths: event.target.value }))
								}
								className={FORM_INPUT_CLASSNAME}
							/>
						</label>
						<label className="space-y-2 text-sm">
							<span className="text-foreground font-medium">Linked DR no.</span>
							<select
								value={form.linkedDrNo}
								onChange={event =>
									setForm(current => ({ ...current, linkedDrNo: event.target.value }))
								}
								className={FORM_INPUT_CLASSNAME}
							>
								<option value="">None</option>
								{(references?.deliveryReceipts ?? []).map(receipt => (
									<option key={receipt.id} value={receipt.drNo}>
										{receipt.drNo} · {receipt.supplierName}
									</option>
								))}
							</select>
						</label>
					</div>

					<div className="grid gap-4 md:grid-cols-2">
						<label className="space-y-2 text-sm">
							<span className="text-foreground font-medium">Recorded by</span>
							<select
								value={form.createdById}
								onChange={event =>
									setForm(current => ({ ...current, createdById: event.target.value }))
								}
								className={FORM_INPUT_CLASSNAME}
							>
								<option value="">Unassigned</option>
								{(references?.users ?? []).map(user => (
									<option key={user.id} value={user.id}>
										{user.name} · {user.role}
									</option>
								))}
							</select>
						</label>
						<label className="space-y-2 text-sm">
							<span className="text-foreground font-medium">Current office</span>
							<select
								value={form.currentOfficeId}
								onChange={event =>
									setForm(current => ({ ...current, currentOfficeId: event.target.value }))
								}
								className={FORM_INPUT_CLASSNAME}
							>
								<option value="">Unassigned</option>
								{(references?.offices ?? []).map(office => (
									<option key={office.id} value={office.id}>
										{office.name}
									</option>
								))}
							</select>
						</label>
					</div>

					<label className="block space-y-2 text-sm">
						<span className="text-foreground font-medium">Remarks</span>
						<textarea
							rows={4}
							value={form.remarks}
							onChange={event => setForm(current => ({ ...current, remarks: event.target.value }))}
							className={FORM_INPUT_CLASSNAME}
							placeholder="Delivery, acceptance, or onboarding notes"
						/>
					</label>

					<div className="border-border bg-muted/30 text-muted-foreground rounded-xl border border-dashed p-4 text-sm">
						The backend automatically creates the initial acquisition event and straight-line
						depreciation schedule. No spreadsheet acrobatics required.
					</div>

					{createAssetMutation.error ? (
						<div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
							{getErrorMessage(createAssetMutation.error)}
						</div>
					) : null}
				</form>
			</AssetModal>
		</PsmsModulePage>
	)
}
