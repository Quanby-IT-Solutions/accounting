"use client"

import { useMemo, useState, type FormEvent } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import {
	useAssetDisposalsQuery,
	useAssetsQuery,
	useCreateAssetDisposalMutation,
} from "@/features/assets/api/use-assets"
import { AssetModal } from "@/features/assets/components/asset-modal"
import {
	formatCount,
	formatCurrency,
	formatDate,
	statusTone,
} from "@/features/assets/lib/asset-formatters"

type DisposalFormState = {
	assetTag: string
	disposalDate: string
	disposalMethod: string
	appraisedValue: string
	proceeds: string
	reason: string
	remarks: string
}

const INPUT_CLASSNAME =
	"w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground shadow-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"

function initialForm(): DisposalFormState {
	return {
		assetTag: "",
		disposalDate: new Date().toISOString().slice(0, 10),
		disposalMethod: "Public Auction",
		appraisedValue: "0.00",
		proceeds: "0.00",
		reason: "",
		remarks: "",
	}
}

function describeError(error: unknown) {
	if (error && typeof error === "object" && "message" in error) {
		const message = (error as { message?: string }).message
		if (typeof message === "string" && message.trim().length > 0) return message
	}
	return "The disposal record could not be saved."
}

export default function AssetDisposalPage() {
	const [isModalOpen, setIsModalOpen] = useState(false)
	const [search, setSearch] = useState("")
	const [methodFilter, setMethodFilter] = useState("all")
	const [form, setForm] = useState<DisposalFormState>(initialForm)

	const assetsQuery = useAssetsQuery()
	const disposalsQuery = useAssetDisposalsQuery()
	const createMutation = useCreateAssetDisposalMutation()

	const assets = assetsQuery.data ?? []
	const disposableAssets = useMemo(
		() => assets.filter(asset => asset.status !== "Disposed"),
		[assets]
	)

	const disposals = useMemo(() => {
		return [...(disposalsQuery.data ?? [])]
			.sort((left, right) => right.disposalDate.localeCompare(left.disposalDate))
			.filter(disposal => {
				if (methodFilter !== "all" && disposal.disposalMethod !== methodFilter) return false
				if (!search.trim()) return true
				const needle = search.trim().toLowerCase()
				return [
					disposal.assetTag,
					disposal.assetDescription,
					disposal.disposalMethod,
					disposal.remarks,
					disposal.referenceNo,
				]
					.join(" ")
					.toLowerCase()
					.includes(needle)
			})
	}, [disposalsQuery.data, methodFilter, search])

	const totalProceeds = disposals.reduce(
		(sum, disposal) => sum + Number(disposal.disposalProceeds ?? 0),
		0
	)
	const disposedAssetCount = new Set(disposals.map(disposal => disposal.assetTag)).size
	const disposalMethods = [
		...new Set((disposalsQuery.data ?? []).map(disposal => disposal.disposalMethod)),
	]

	const openModal = () => {
		setForm({
			...initialForm(),
			assetTag: disposableAssets[0]?.assetTag ?? "",
		})
		setIsModalOpen(true)
	}

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault()
		const combinedRemarks = [form.reason.trim(), form.remarks.trim()].filter(Boolean).join(" — ")
		await createMutation.mutateAsync({
			assetTag: form.assetTag,
			disposalDate: form.disposalDate,
			disposalMethod: form.disposalMethod,
			appraisedValue: form.appraisedValue,
			disposalProceeds: form.proceeds,
			remarks: combinedRemarks || undefined,
		})
		setIsModalOpen(false)
	}

	return (
		<PsmsModulePage
			title="Asset Disposal"
			description="Close the lifecycle cleanly with disposal approvals, proceeds, and audit-ready documentation."
			headerChildren={
				<button
					type="button"
					onClick={openModal}
					className="bg-primary text-primary-foreground rounded-lg px-4 py-2 text-sm font-medium shadow-sm transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-60"
					disabled={disposableAssets.length === 0}
				>
					+ New disposal
				</button>
			}
		>
			<div className="space-y-5">
				<div className="grid gap-4 md:grid-cols-3">
					<label className="space-y-2 text-sm">
						<span className="text-foreground font-medium">Appraised value</span>
						<input
							inputMode="decimal"
							value={form.appraisedValue}
							onChange={event =>
								setForm(current => ({ ...current, appraisedValue: event.target.value }))
							}
							className={INPUT_CLASSNAME}
							placeholder="0.00"
						/>
					</label>
					<div className="border-border bg-card rounded-2xl border p-4 shadow-sm">
						<p className="text-muted-foreground text-sm">Disposable assets</p>
						<p className="text-foreground mt-2 text-2xl font-semibold">
							{formatCount(disposableAssets.length)}
						</p>
						<p className="text-muted-foreground mt-1 text-xs">
							Everything not already marked as disposed.
						</p>
					</div>
					<div className="border-border bg-card rounded-2xl border p-4 shadow-sm">
						<p className="text-muted-foreground text-sm">Disposed assets</p>
						<p className="mt-2 text-2xl font-semibold text-rose-700 dark:text-rose-300">
							{formatCount(disposedAssetCount)}
						</p>
						<p className="text-muted-foreground mt-1 text-xs">
							Lifecycle closes automatically after a disposal entry.
						</p>
					</div>
					<div className="border-border bg-card rounded-2xl border p-4 shadow-sm">
						<p className="text-muted-foreground text-sm">Reported proceeds</p>
						<p className="text-foreground mt-2 text-2xl font-semibold">
							{formatCurrency(totalProceeds)}
						</p>
						<p className="text-muted-foreground mt-1 text-xs">
							Summed from the currently filtered disposal set.
						</p>
					</div>
				</div>

				<div className="border-border bg-card rounded-2xl border p-4 shadow-sm">
					<div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
						<div className="flex flex-1 flex-col gap-3 md:flex-row">
							<input
								value={search}
								onChange={event => setSearch(event.target.value)}
								placeholder="Search disposals by asset, method, reference, or reason"
								className={INPUT_CLASSNAME}
							/>
							<select
								value={methodFilter}
								onChange={event => setMethodFilter(event.target.value)}
								className={INPUT_CLASSNAME}
							>
								<option value="all">All disposal methods</option>
								{disposalMethods.map(method => (
									<option key={method} value={method}>
										{method}
									</option>
								))}
							</select>
						</div>
						<div className="text-muted-foreground text-sm">
							{disposalsQuery.isLoading
								? "Loading disposals…"
								: `${formatCount(disposals.length)} records`}
						</div>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="divide-border min-w-full divide-y text-sm">
							<thead>
								<tr className="text-muted-foreground text-left text-xs tracking-wide uppercase">
									<th className="px-3 py-3 font-medium">Reference</th>
									<th className="px-3 py-3 font-medium">Asset</th>
									<th className="px-3 py-3 font-medium">Date</th>
									<th className="px-3 py-3 font-medium">Method</th>
									<th className="px-3 py-3 text-right font-medium">Proceeds</th>
									<th className="px-3 py-3 font-medium">Remarks</th>
								</tr>
							</thead>
							<tbody className="divide-border divide-y">
								{disposals.map(disposal => (
									<tr key={disposal.id} className="align-top">
										<td className="text-foreground px-3 py-3 font-medium">
											{disposal.referenceNo}
										</td>
										<td className="px-3 py-3">
											<p className="text-foreground font-medium">{disposal.assetTag}</p>
											<p className="text-muted-foreground mt-1 text-xs">
												{disposal.assetDescription}
											</p>
											<span
												className={`mt-2 inline-flex rounded-full border px-2 py-1 text-xs ${statusTone("Disposed")}`}
											>
												Disposed
											</span>
										</td>
										<td className="text-muted-foreground px-3 py-3">
											{formatDate(disposal.disposalDate)}
										</td>
										<td className="text-muted-foreground px-3 py-3">{disposal.disposalMethod}</td>
										<td className="text-foreground px-3 py-3 text-right">
											{formatCurrency(disposal.disposalProceeds)}
										</td>
										<td className="text-muted-foreground px-3 py-3">{disposal.remarks || "—"}</td>
									</tr>
								))}
								{!disposalsQuery.isLoading && disposals.length === 0 ? (
									<tr>
										<td
											colSpan={6}
											className="text-muted-foreground px-3 py-10 text-center text-sm"
										>
											No disposal records match the current filters.
										</td>
									</tr>
								) : null}
							</tbody>
						</table>
					</RecordTableViewport>
				</div>
			</div>

			<AssetModal
				open={isModalOpen}
				title="Record asset disposal"
				description="This creates the disposal record and posts the final lifecycle event in one move."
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
							form="asset-disposal-form"
							className="bg-primary text-primary-foreground rounded-lg px-4 py-2 text-sm font-medium transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-60"
							disabled={createMutation.isPending}
						>
							{createMutation.isPending ? "Saving…" : "Save disposal"}
						</button>
					</div>
				}
			>
				<form id="asset-disposal-form" onSubmit={handleSubmit} className="space-y-5">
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
								{disposableAssets.map(asset => (
									<option key={asset.id} value={asset.assetTag}>
										{asset.assetTag} · {asset.description}
									</option>
								))}
							</select>
						</label>
						<label className="space-y-2 text-sm">
							<span className="text-foreground font-medium">Disposal date</span>
							<input
								type="date"
								required
								value={form.disposalDate}
								onChange={event =>
									setForm(current => ({ ...current, disposalDate: event.target.value }))
								}
								className={INPUT_CLASSNAME}
							/>
						</label>
					</div>

					<div className="grid gap-4 md:grid-cols-2">
						<label className="space-y-2 text-sm">
							<span className="text-foreground font-medium">Disposal method</span>
							<select
								required
								value={form.disposalMethod}
								onChange={event =>
									setForm(current => ({ ...current, disposalMethod: event.target.value }))
								}
								className={INPUT_CLASSNAME}
							>
								{[
									"Public Auction",
									"Donation",
									"Transfer to Another Agency",
									"Write-off",
									"Destruction",
								].map(method => (
									<option key={method} value={method}>
										{method}
									</option>
								))}
							</select>
						</label>
						<label className="space-y-2 text-sm">
							<span className="text-foreground font-medium">Proceeds</span>
							<input
								inputMode="decimal"
								value={form.proceeds}
								onChange={event =>
									setForm(current => ({ ...current, proceeds: event.target.value }))
								}
								className={INPUT_CLASSNAME}
								placeholder="0.00"
							/>
						</label>
					</div>

					<label className="block space-y-2 text-sm">
						<span className="text-foreground font-medium">Reason</span>
						<textarea
							rows={4}
							value={form.reason}
							onChange={event => setForm(current => ({ ...current, reason: event.target.value }))}
							className={INPUT_CLASSNAME}
							placeholder="Why is this asset being disposed?"
						/>
					</label>

					<label className="block space-y-2 text-sm">
						<span className="text-foreground font-medium">Remarks</span>
						<textarea
							rows={3}
							value={form.remarks}
							onChange={event => setForm(current => ({ ...current, remarks: event.target.value }))}
							className={INPUT_CLASSNAME}
							placeholder="Approval, committee, or disposal notes"
						/>
					</label>

					{createMutation.error ? (
						<div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
							{describeError(createMutation.error)}
						</div>
					) : null}
				</form>
			</AssetModal>
		</PsmsModulePage>
	)
}
