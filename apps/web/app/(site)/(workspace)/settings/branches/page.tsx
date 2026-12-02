"use client"

import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { orpc } from "@/services/orpc/client"
import { MAX_INVOICE_SERIAL } from "@/features/sales-invoice-official-receipt/lib/invoice-numbering"

const DOCUMENT_TYPES = [
	{ value: "sales_invoice", label: "Sales invoice" },
	{ value: "service_invoice", label: "Service invoice" },
	{ value: "commercial_invoice", label: "Commercial invoice" },
] as const

export default function BranchSettingsPage() {
	const directory = useQuery(orpc.einvoiceFunctional.branchDirectory.queryOptions())
	const saveBranch = useMutation(orpc.einvoiceFunctional.saveBranch.mutationOptions())
	const saveSeries = useMutation(orpc.einvoiceFunctional.saveBranchSeries.mutationOptions())
	const [code, setCode] = useState("001")
	const [name, setName] = useState("")
	const [address, setAddress] = useState("")
	const [tinSuffix, setTinSuffix] = useState("00001")
	const [documentType, setDocumentType] =
		useState<(typeof DOCUMENT_TYPES)[number]["value"]>("sales_invoice")
	const [prefix, setPrefix] = useState("")
	const [startNo, setStartNo] = useState("1")
	const [endNo, setEndNo] = useState("999999")
	const [atpNo, setAtpNo] = useState("")
	const [ptuNo, setPtuNo] = useState("")
	const [formError, setFormError] = useState<string | null>(null)
	const [savedMessage, setSavedMessage] = useState<string | null>(null)

	const data = directory.data
	const branches = data?.branches ?? []
	const series = data?.series ?? []

	async function save(event: React.FormEvent) {
		event.preventDefault()
		setFormError(null)
		setSavedMessage(null)
		if (!/^\d{3}$/.test(code)) {
			setFormError("Use a three-digit branch code. 000 is the head office.")
			return
		}
		if (!name.trim() || !address.trim()) {
			setFormError("Enter the branch name and address.")
			return
		}
		const start = Number(startNo)
		const end = Number(endNo)
		const withSeries = code !== "000"
		if (
			withSeries &&
			(![startNo, endNo].every(value => /^\d+$/.test(value.trim())) ||
				![start, end].every(
					value => Number.isSafeInteger(value) && value >= 1 && value <= MAX_INVOICE_SERIAL
				))
		) {
			setFormError("Enter whole numbers from 1 to 999,999,999,999 for the ATP/PTU range.")
			return
		}
		if (withSeries && end < start) {
			setFormError("Range end cannot be lower than range start.")
			return
		}
		try {
			await saveBranch.mutateAsync({
				code,
				name: name.trim(),
				address: address.trim(),
				tinBranchSuffix: tinSuffix.trim() || undefined,
			})
			if (withSeries) {
				await saveSeries.mutateAsync({
					branchCode: code,
					documentType,
					prefix: prefix.trim() || undefined,
					startNo: start,
					nextNo: start,
					endNo: end,
					atpNo: atpNo.trim() || undefined,
					ptuNo: ptuNo.trim() || undefined,
				})
			}
			setSavedMessage(
				code === "000"
					? "Head office saved. Its invoice numbers continue from the current series."
					: "Branch and invoice series saved."
			)
			await directory.refetch()
		} catch (error) {
			setFormError(
				`${getApiErrorMessage(error, "Unable to save the branch.")} Your entries are kept. Review the current series and next unused number before retrying.`
			)
		}
	}

	return (
		<main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6">
			<header className="space-y-2">
				<h1 className="text-2xl font-semibold tracking-tight">Branches</h1>
				<p className="text-muted-foreground text-sm leading-relaxed">
					Each workspace keeps its own sales invoice series. Branch 000 is the head office. Every
					other branch has its own counter, optional prefix, and ATP/PTU range.
				</p>
			</header>

			{directory.isLoading ? (
				<p role="status" className="text-muted-foreground text-sm">
					Loading branches…
				</p>
			) : directory.isError ? (
				<div role="alert" className="border-destructive/40 bg-destructive/10 rounded-lg border p-4">
					<p className="text-destructive text-sm">
						{getApiErrorMessage(directory.error, "Branches could not be loaded.")}
					</p>
					<Button
						className="mt-3"
						type="button"
						variant="outline"
						onClick={() => void directory.refetch()}
					>
						Try again
					</Button>
				</div>
			) : data && !data.ready ? (
				<p role="status" className="bg-muted text-muted-foreground rounded-lg border p-4 text-sm">
					Branch series need a database update. Existing invoice numbers stay on the head-office
					series until that update is applied.
				</p>
			) : (
				<>
					<section className="bg-card rounded-lg border" aria-labelledby="branch-series-list">
						<div className="border-b px-4 py-3">
							<h2 id="branch-series-list" className="text-base font-semibold">
								Invoice series
							</h2>
							<p className="text-muted-foreground text-sm">
								Last issued number for each branch. Head office 000 continues from the company
								series.
							</p>
						</div>
						{branches.length === 0 ? (
							<p className="text-muted-foreground px-4 py-6 text-sm">No branches are saved yet.</p>
						) : (
							<div className="overflow-x-auto">
								<table className="w-full min-w-[720px] text-sm">
									<thead className="bg-muted/50 text-left">
										<tr>
											<th className="px-4 py-3 font-medium">Branch</th>
											<th className="px-4 py-3 font-medium">Address</th>
											<th className="px-4 py-3 font-medium">TIN branch</th>
											<th className="px-4 py-3 font-medium">Series</th>
											<th className="px-4 py-3 font-medium">Last issued</th>
											<th className="px-4 py-3 font-medium">Next</th>
											<th className="px-4 py-3 font-medium">Range</th>
										</tr>
									</thead>
									<tbody>
										{branches.map(branch => {
											const rows = series.filter(row => row.branchCode === branch.code)
											if (rows.length === 0) {
												return (
													<tr key={branch.id} className="border-t">
														<td className="px-4 py-3">
															{branch.code} · {branch.name}
														</td>
														<td className="px-4 py-3">{branch.address}</td>
														<td className="px-4 py-3">{branch.tinBranchSuffix || "—"}</td>
														<td className="text-muted-foreground px-4 py-3" colSpan={4}>
															No invoice series yet.
														</td>
													</tr>
												)
											}
											return rows.map(row => (
												<tr
													key={`${branch.id}-${row.source}-${row.documentType}`}
													className="border-t"
												>
													<td className="px-4 py-3">
														{branch.code} · {branch.name}
													</td>
													<td className="px-4 py-3">{branch.address}</td>
													<td className="px-4 py-3">{branch.tinBranchSuffix || "—"}</td>
													<td className="px-4 py-3">
														{row.documentType.replaceAll("_", " ")}
														{row.prefix ? ` · ${row.prefix}` : ""}
														{row.atpNo ? ` · ATP ${row.atpNo}` : ""}
														{row.ptuNo ? ` · PTU ${row.ptuNo}` : ""}
													</td>
													<td className="px-4 py-3">{row.lastIssued ?? "None"}</td>
													<td className="px-4 py-3">{row.nextNo}</td>
													<td className="px-4 py-3">
														{row.startNo}–{row.endNo}
													</td>
												</tr>
											))
										})}
									</tbody>
								</table>
							</div>
						)}
					</section>

					{data?.canWrite ? (
						<form
							className="bg-card space-y-4 rounded-lg border p-4"
							onSubmit={event => void save(event)}
						>
							<div className="space-y-1">
								<h2 className="text-base font-semibold">Add or update a branch</h2>
								<p className="text-muted-foreground text-sm">
									000 is reserved for the head office. Use a distinct branch prefix or a range that
									does not overlap another series with the same prefix. The server checks for
									duplicate invoice numbers before saving.
								</p>
							</div>
							{formError ? (
								<p role="alert" className="text-destructive text-sm">
									{formError}
								</p>
							) : null}
							{savedMessage ? (
								<p role="status" className="text-sm">
									{savedMessage}
								</p>
							) : null}
							<div className="grid gap-3 sm:grid-cols-2">
								<div className="space-y-1.5">
									<Label htmlFor="branch-code">Branch code</Label>
									<Input
										id="branch-code"
										inputMode="numeric"
										maxLength={3}
										value={code}
										onChange={event => setCode(event.target.value)}
									/>
								</div>
								<div className="space-y-1.5">
									<Label htmlFor="branch-name">Name</Label>
									<Input
										id="branch-name"
										value={name}
										onChange={event => setName(event.target.value)}
									/>
								</div>
								<div className="space-y-1.5 sm:col-span-2">
									<Label htmlFor="branch-address">Address</Label>
									<Input
										id="branch-address"
										value={address}
										onChange={event => setAddress(event.target.value)}
									/>
								</div>
								<div className="space-y-1.5">
									<Label htmlFor="tin-suffix">TIN branch suffix</Label>
									<Input
										id="tin-suffix"
										inputMode="numeric"
										maxLength={5}
										value={tinSuffix}
										onChange={event => setTinSuffix(event.target.value)}
									/>
								</div>
								<div className="space-y-1.5">
									<Label htmlFor="series-type">Invoice series</Label>
									<select
										id="series-type"
										className="border-input bg-background h-9 w-full rounded-md border px-2 text-sm"
										value={documentType}
										onChange={event =>
											setDocumentType(
												event.target.value as (typeof DOCUMENT_TYPES)[number]["value"]
											)
										}
									>
										{DOCUMENT_TYPES.map(option => (
											<option key={option.value} value={option.value}>
												{option.label}
											</option>
										))}
									</select>
								</div>
								<div className="space-y-1.5">
									<Label htmlFor="series-prefix">Prefix (optional)</Label>
									<Input
										id="series-prefix"
										maxLength={12}
										value={prefix}
										onChange={event => setPrefix(event.target.value)}
									/>
								</div>
								<div className="space-y-1.5">
									<Label htmlFor="range-start">Range start</Label>
									<Input
										id="range-start"
										inputMode="numeric"
										value={startNo}
										onChange={event => setStartNo(event.target.value)}
									/>
								</div>
								<div className="space-y-1.5">
									<Label htmlFor="range-end">Range end</Label>
									<Input
										id="range-end"
										inputMode="numeric"
										value={endNo}
										onChange={event => setEndNo(event.target.value)}
									/>
								</div>
								<div className="space-y-1.5">
									<Label htmlFor="atp-no">ATP number</Label>
									<Input
										id="atp-no"
										value={atpNo}
										onChange={event => setAtpNo(event.target.value)}
									/>
								</div>
								<div className="space-y-1.5">
									<Label htmlFor="ptu-no">PTU number</Label>
									<Input
										id="ptu-no"
										value={ptuNo}
										onChange={event => setPtuNo(event.target.value)}
									/>
								</div>
							</div>
							<Button type="submit" disabled={saveBranch.isPending || saveSeries.isPending}>
								{saveBranch.isPending || saveSeries.isPending ? "Saving…" : "Save branch"}
							</Button>
						</form>
					) : (
						<p className="text-muted-foreground text-sm">
							You can review branch series. Saving a branch needs accounting write access.
						</p>
					)}
				</>
			)}
		</main>
	)
}
