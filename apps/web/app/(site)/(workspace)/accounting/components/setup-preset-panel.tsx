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

export type SetupPresetRow = { code: string; name: string; detail: string }

export function SetupPresetPanel({
	module,
	title,
	description,
	rows,
}: {
	module: "accounts" | "tax"
	title: string
	description: string
	rows: readonly SetupPresetRow[]
}) {
	const [open, setOpen] = useState(false)
	const [applying, setApplying] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const [message, setMessage] = useState<string | null>(null)
	const requestPending = useRef(false)
	const recordLabel = module === "accounts" ? "accounts" : "tax codes"
	const previewRows =
		module === "accounts"
			? [...rows].sort((left, right) =>
					left.code.localeCompare(right.code, undefined, { numeric: true })
				)
			: rows

	async function applyPreset() {
		if (requestPending.current) return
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
			setMessage(
				added === 0
					? "All preset codes already exist in your company."
					: `Preset applied${typeof added === "number" ? `: ${added} records added` : ""}. Review and save this setup step when ready.`
			)
			notifyWorkspaceRefresh()
			setOpen(false)
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Unable to apply preset.")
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
				if (nextOpen) setError(null)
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
								{rows.length} ready-to-use {recordLabel}. Review before adding to your company.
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
					<div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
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
									</tr>
								))}
							</tbody>
						</table>
					</div>
					{error ? (
						<p
							role="alert"
							className="mt-4 rounded-lg bg-red-50 px-3 py-2.5 text-sm leading-relaxed text-red-700 dark:bg-red-950/40 dark:text-red-300"
						>
							{error}
						</p>
					) : null}
				</div>
				<DialogFooter className="border-slate-200 bg-slate-50 px-5 py-4 sm:px-6 dark:border-slate-800 dark:bg-slate-900/50">
					<DialogClose
						render={
							<Button type="button" variant="outline" className="h-10 px-4" disabled={applying} />
						}
					>
						Cancel
					</DialogClose>
					<Button
						type="button"
						className="h-10 bg-[#15395b] px-4 text-white hover:bg-[#1e4b72]"
						disabled={applying}
						onClick={() => void applyPreset()}
					>
						{applying ? "Applying preset..." : "Apply preset to my company"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	)
}
