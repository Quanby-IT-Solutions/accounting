"use client"

import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { orpc } from "@/services/orpc/client"

import {
	formatSerial,
	MAX_INVOICE_SERIAL,
	serialError,
	serialGuide,
	typeSerial,
} from "../lib/invoice-numbering"

type BranchSeriesSetupProps = {
	documentType: "sales_invoice" | "service_invoice" | "commercial_invoice"
	canConfigure: boolean
	/** The company's invoice number length. */
	digits?: number
}

export function BranchSeriesSetup({ documentType, canConfigure, digits }: BranchSeriesSetupProps) {
	const schema = useQuery(orpc.einvoiceFunctional.schemaStatus.queryOptions())
	const series = useQuery({
		...orpc.einvoiceFunctional.branchSeries.queryOptions(),
		enabled: schema.data?.birFunctional === true,
	})
	const saveSeries = useMutation(orpc.einvoiceFunctional.saveBranchSeries.mutationOptions())
	const [branchCode, setBranchCode] = useState("")
	const [startNo, setStartNo] = useState(() => formatSerial(1, digits))
	const [endNo, setEndNo] = useState(() => formatSerial(100, digits))
	const [error, setError] = useState<string | null>(null)
	const rows = (series.data ?? []).filter(row => row.documentType === documentType)

	async function save() {
		setError(null)
		if (!/^\d{5}$/.test(branchCode) || branchCode === "00000") {
			setError("Choose a five-digit branch code. 00000 keeps the existing head-office series.")
			return
		}
		const lengthError = digits
			? (serialError("Starting number", startNo, digits) ??
				serialError("Last number", endNo, digits))
			: null
		if (lengthError) {
			setError(lengthError)
			return
		}
		const start = Number(startNo)
		const end = Number(endNo)
		if (
			![startNo, endNo].every(value => /^\d+$/.test(value.trim())) ||
			![start, end].every(
				value => Number.isSafeInteger(value) && value >= 1 && value <= MAX_INVOICE_SERIAL
			)
		) {
			setError("Enter whole numbers from 1 to 999,999,999,999 for the branch range.")
			return
		}
		if (end < start) {
			setError("Range end cannot be lower than range start.")
			return
		}
		try {
			await saveSeries.mutateAsync({
				branchCode,
				documentType,
				startNo: start,
				nextNo: start,
				endNo: end,
			})
			await series.refetch()
		} catch (failure) {
			const message =
				failure instanceof Error ? failure.message : "Unable to save the branch series."
			setError(
				`${message} Your entries are kept. Review the current series and next unused number before retrying.`
			)
		}
	}

	return (
		<details className="text-sm">
			<summary className="w-fit cursor-pointer font-medium">
				Number other branches separately (optional)
			</summary>
			<div className="mt-4 space-y-4">
				<p className="text-muted-foreground leading-relaxed">
					The head office uses the company range. Give a branch a range that does not overlap
					another series with the same prefix. Manage branch prefixes and last-issued numbers in{" "}
					<a className="text-primary underline" href="/settings/branches">
						Settings
					</a>
					.
				</p>
				{schema.data && !schema.data.birFunctional ? (
					<p role="status" className="text-sm">
						Branch series need a database update. The head-office series keeps working.
					</p>
				) : series.isLoading ? (
					<p role="status" className="text-muted-foreground text-sm">
						Loading branch series…
					</p>
				) : series.isError ? (
					<p role="alert" className="text-destructive text-sm">
						Unable to load branch series.
					</p>
				) : rows.length === 0 ? (
					<p className="text-muted-foreground text-sm">No branch series is saved yet.</p>
				) : (
					<ul className="text-sm">
						{rows.map(row => (
							<li key={row.id}>
								Branch {row.branchCode}
								{row.branchName ? ` · ${row.branchName}` : ""}: last issued{" "}
								{row.lastIssued === null ? "none" : formatSerial(row.lastIssued, digits)}, next{" "}
								{formatSerial(row.nextNo, digits)} through {formatSerial(row.endNo, digits)}
							</li>
						))}
					</ul>
				)}
				{error ? (
					<p role="alert" className="text-destructive text-sm">
						{error}
					</p>
				) : null}
				{saveSeries.isSuccess ? (
					<p role="status" className="text-sm">
						Branch series saved. The company series was not changed.
					</p>
				) : null}
				{canConfigure && digits ? (
					<p className="text-muted-foreground">{serialGuide(digits)}</p>
				) : null}
				{canConfigure ? (
					<div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
						<div className="space-y-1.5">
							<Label htmlFor="branch-series-code">Branch code</Label>
							<Input
								id="branch-series-code"
								className="h-10"
								inputMode="numeric"
								maxLength={5}
								placeholder="00001"
								value={branchCode}
								onChange={event => setBranchCode(event.target.value)}
							/>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="branch-series-start">Starting number</Label>
							<Input
								id="branch-series-start"
								className="h-10"
								inputMode="numeric"
								value={startNo}
								onChange={event => setStartNo(typeSerial(startNo, event.target.value, digits))}
							/>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor="branch-series-end">Last number</Label>
							<Input
								id="branch-series-end"
								className="h-10"
								inputMode="numeric"
								value={endNo}
								onChange={event => setEndNo(typeSerial(endNo, event.target.value, digits))}
							/>
						</div>
						<Button
							type="button"
							variant="outline"
							className="h-10"
							disabled={saveSeries.isPending}
							onClick={() => void save()}
						>
							{saveSeries.isPending ? "Saving branch series…" : "Save branch series"}
						</Button>
					</div>
				) : null}
			</div>
		</details>
	)
}
