"use client"

import { useRef, useState } from "react"

import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/core/components/ui/dialog"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { notifyWorkspaceRefresh } from "@/services/realtime/workspace-events"

import type { SetupRecord } from "./setup-module-page"

export type SetupPresetRow = { code: string; name: string; detail: string }

export function SetupPresetPanel({
	module,
	title,
	description,
	rows,
	savedRecords,
	onApplied,
}: {
	module: "accounts" | "tax"
	title: string
	description: string
	rows: readonly SetupPresetRow[]
	savedRecords: readonly SetupRecord[]
	onApplied: () => Promise<SetupRecord[]>
}) {
	const [open, setOpen] = useState(false)
	const [applying, setApplying] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const [message, setMessage] = useState<string | null>(null)
	const [awaitingVerification, setAwaitingVerification] = useState(false)
	const requestPending = useRef(false)
	const savedRequest = useRef<{ added: number | null } | null>(null)
	const recordLabel = module === "accounts" ? "accounts" : "tax codes"
	const singleRecordLabel = module === "accounts" ? "account" : "tax code"
	const codeKey = module === "accounts" ? "accountCode" : "code"
	const savedByCode = new Map(savedRecords.map(record => [String(record[codeKey]).trim(), record]))
	const previewRows =
		module === "accounts"
			? [...rows].sort((left, right) =>
					left.code.localeCompare(right.code, undefined, { numeric: true })
				)
			: rows

	async function verifySavedRecords() {
		const records = await onApplied()
		const byCode = new Map(records.map(record => [String(record[codeKey]).trim(), record]))
		const missing = rows.filter(row => !byCode.has(row.code))
		if (missing.length)
			throw new Error(
				`Saved records do not match this preview. Missing codes: ${missing.map(row => row.code).join(", ")}. The web and backend presets may be from different versions.`
			)
		const archived = rows.filter(row => byCode.get(row.code)?.status === "Archived").length
		const added = savedRequest.current?.added
		setMessage(
			`${added === 0 ? `All ${rows.length} preset ${rows.length === 1 ? singleRecordLabel : recordLabel} ${rows.length === 1 ? "is" : "are"} already saved.` : typeof added === "number" ? `${added} new ${added === 1 ? singleRecordLabel : recordLabel} saved.` : "Preset save verified."} Verified ${rows.length} saved ${rows.length === 1 ? "code" : "codes"}.${archived ? ` ${archived} ${archived === 1 ? "remains" : "remain"} archived.` : ""} Existing statuses and mappings are preserved.`
		)
		savedRequest.current = null
		setAwaitingVerification(false)
		setError(null)
		notifyWorkspaceRefresh()
		setOpen(false)
	}

	async function applyPreset() {
		if (requestPending.current) return
		// A completed POST is never repeated just because its subsequent read failed.
		if (savedRequest.current) return retryVerification()
		requestPending.current = true
		setApplying(true)
		setError(null)
		setMessage(null)
		try {
			const response = await fetch("/api/v1/setup/initialize-records", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ module }),
			})
			const result = (await response.json().catch(() => null)) as unknown
			if (!response.ok) throw new Error(getApiErrorMessage(result, "Unable to apply preset."))
			const added = (result as { added?: number } | null)?.added
			savedRequest.current = {
				added: Number.isSafeInteger(added) && Number(added) >= 0 ? Number(added) : null,
			}
			setAwaitingVerification(true)
			await verifySavedRecords()
		} catch (cause) {
			const reason = cause instanceof Error ? cause.message : "Unable to apply preset."
			setError(
				savedRequest.current
					? `The preset save request succeeded, but reloading or verifying the saved records failed. ${reason} Retry saved records to check again; this will not apply the preset again.`
					: reason
			)
		} finally {
			requestPending.current = false
			setApplying(false)
		}
	}

	async function retryVerification() {
		if (requestPending.current || !savedRequest.current) return
		requestPending.current = true
		setApplying(true)
		setError(null)
		try {
			await verifySavedRecords()
		} catch (cause) {
			setError(
				`The preset save request succeeded, but reloading or verifying the saved records failed. ${cause instanceof Error ? cause.message : "Unable to reload saved records."} Retry saved records to check again; this will not apply the preset again.`
			)
		} finally {
			requestPending.current = false
			setApplying(false)
		}
	}

	return (
		<Dialog
			open={open}
			disablePointerDismissal={applying}
			onOpenChange={(nextOpen, details) => {
				if (requestPending.current) {
					details.cancel()
					return
				}
				setOpen(nextOpen)
				if (nextOpen && !savedRequest.current) setError(null)
			}}
		>
			<section
				className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-950"
				aria-label={`${title} preset`}
			>
				<div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
					<div className="flex min-w-0 items-start gap-3.5">
						<div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-900 dark:text-slate-200">
							<svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
								<rect
									x="3.5"
									y="3.5"
									width="17"
									height="17"
									rx="3"
									stroke="currentColor"
									strokeWidth="1.5"
								/>
								<path
									d="M4 9h16M9 9v11M12.5 12.5H17M12.5 16.5H17"
									stroke="currentColor"
									strokeWidth="1.5"
									strokeLinecap="round"
								/>
							</svg>
						</div>
						<div className="min-w-0 space-y-1">
							<p className="text-[10px] font-semibold tracking-[0.16em] text-slate-500 uppercase dark:text-slate-400">
								Optional preset
							</p>
							<h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
							<p className="text-sm leading-relaxed text-slate-500 dark:text-slate-400">
								{rows.length} preset {recordLabel} to review for your company.
							</p>
						</div>
					</div>
					<DialogTrigger
						render={
							<Button
								type="button"
								variant="outline"
								className="h-10 w-full border-slate-200 px-4 text-slate-700 sm:w-auto dark:border-slate-700 dark:text-slate-200"
								disabled={applying}
							/>
						}
					>
						Preview preset
						<span aria-hidden="true" className="ml-1">
							↗
						</span>
					</DialogTrigger>
				</div>
				{message ? (
					<p
						role="status"
						className="mt-4 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm leading-relaxed text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
					>
						{message}
					</p>
				) : null}
				{error && !open ? (
					<p role="alert" className="text-destructive mt-4 text-sm">
						{error}
					</p>
				) : null}
			</section>
			<DialogContent
				className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-2xl"
				showCloseButton={!applying}
				aria-busy={applying}
			>
				<DialogHeader className="border-b border-slate-200 px-5 py-5 pr-12 sm:px-6 sm:py-6 dark:border-slate-800">
					<p className="text-[10px] font-semibold tracking-[0.16em] text-slate-500 uppercase dark:text-slate-400">
						Company preset · {rows.length} {recordLabel}
					</p>
					<DialogTitle className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
						{title}
					</DialogTitle>
					<DialogDescription className="text-sm leading-relaxed">{description}</DialogDescription>
				</DialogHeader>
				<div className="min-h-0 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6">
					<p className="mb-4 rounded-xl bg-slate-50 px-3.5 py-3 text-xs leading-relaxed text-slate-600 dark:bg-slate-900 dark:text-slate-300">
						Adds missing codes only to your company. Existing names, statuses, mappings and custom
						records stay unchanged.
					</p>
					<div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
						<table data-app-table="" className="w-full text-left text-sm">
							<caption className="sr-only">
								{title}: {rows.length} {recordLabel} included in this preset
							</caption>
							<thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-900 dark:text-slate-400">
								<tr>
									<th scope="col" className="w-20 px-3 py-3 font-medium sm:w-24">
										Code
									</th>
									<th scope="col" className="px-3 py-3 font-medium">
										Name
									</th>
									<th scope="col" className="hidden px-3 py-3 font-medium sm:table-cell">
										Details
									</th>
									<th scope="col" className="w-32 px-3 py-3 font-medium">
										Saved status
									</th>
								</tr>
							</thead>
							<tbody className="divide-y divide-slate-100 dark:divide-slate-800">
								{previewRows.map(row => (
									<tr key={row.code} className="bg-white dark:bg-slate-950">
										<td className="px-3 py-3 align-top font-mono text-xs font-medium text-slate-600 dark:text-slate-300">
											{row.code}
										</td>
										<td className="px-3 py-3 font-medium text-slate-800 dark:text-slate-100">
											{row.name}
											<span className="mt-1 block text-xs font-normal text-slate-500 sm:hidden dark:text-slate-400">
												{row.detail}
											</span>
										</td>
										<td className="hidden px-3 py-3 text-slate-500 sm:table-cell dark:text-slate-400">
											{row.detail}
										</td>
										<td className="px-3 py-3 text-xs text-slate-600 dark:text-slate-300">
											{savedByCode.has(row.code)
												? `Already saved · ${savedByCode.get(row.code)!.status}`
												: "Will add"}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</div>
				<DialogFooter className="flex-col items-stretch border-slate-200 bg-slate-50 px-5 py-4 sm:flex-col sm:px-6 dark:border-slate-800 dark:bg-slate-900/50">
					{error ? (
						<p
							role="alert"
							className="rounded-lg bg-red-50 px-3 py-2.5 text-sm leading-relaxed text-red-700 dark:bg-red-950/40 dark:text-red-300"
						>
							{error}
						</p>
					) : null}
					<div className="flex flex-wrap justify-end gap-2">
						<DialogClose
							render={
								<Button type="button" variant="outline" className="h-10 px-4" disabled={applying} />
							}
						>
							{awaitingVerification ? "Close" : "Cancel"}
						</DialogClose>
						<Button
							type="button"
							className="h-10 bg-[#15395b] px-4 text-white hover:bg-[#1e4b72]"
							disabled={applying}
							onClick={() => void (awaitingVerification ? retryVerification() : applyPreset())}
						>
							{applying
								? awaitingVerification
									? "Verifying saved records..."
									: "Applying preset..."
								: awaitingVerification
									? "Retry saved records"
									: "Apply preset to my company"}
						</Button>
					</div>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	)
}
