"use client"

import { useState } from "react"

import { Button } from "@/core/components/ui/button"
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
	const [expanded, setExpanded] = useState(false)
	const [applying, setApplying] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const [message, setMessage] = useState<string | null>(null)

	async function applyPreset() {
		if (applying) return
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
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Unable to apply preset.")
		} finally {
			setApplying(false)
		}
	}

	return (
		<section className="bg-muted/30 rounded-xl border p-4" aria-label={`${title} preset`}>
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div className="max-w-2xl space-y-1">
					<h2 className="text-sm font-semibold">{title}</h2>
					<p className="text-muted-foreground text-sm">{description}</p>
					<p className="text-muted-foreground text-xs">
						Adds missing codes only to your company. Existing names, statuses, mappings and custom
						records stay unchanged.
					</p>
				</div>
				<Button
					type="button"
					variant="outline"
					onClick={() => setExpanded(value => !value)}
					disabled={applying}
				>
					{expanded ? "Hide preset" : "Preview preset"}
				</Button>
			</div>
			{expanded ? (
				<div className="mt-4 space-y-4">
					<div className="overflow-x-auto rounded-lg border">
						<table className="w-full text-left text-sm">
							<thead className="bg-muted">
								<tr>
									<th className="px-3 py-2">Code</th>
									<th className="px-3 py-2">Name</th>
									<th className="px-3 py-2">Details</th>
								</tr>
							</thead>
							<tbody>
								{rows.map(row => (
									<tr key={row.code} className="border-t">
										<td className="px-3 py-2 font-medium">{row.code}</td>
										<td className="px-3 py-2">{row.name}</td>
										<td className="text-muted-foreground px-3 py-2">{row.detail}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
					<Button type="button" disabled={applying} onClick={() => void applyPreset()}>
						{applying ? "Applying preset..." : "Apply preset to my company"}
					</Button>
				</div>
			) : null}
			{error ? (
				<p role="alert" className="text-destructive mt-3 text-sm">
					{error}
				</p>
			) : null}
			{message ? (
				<p role="status" className="mt-3 text-sm">
					{message}
				</p>
			) : null}
		</section>
	)
}
