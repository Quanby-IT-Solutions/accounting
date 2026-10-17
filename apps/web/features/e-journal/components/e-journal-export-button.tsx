"use client"

import { useState } from "react"
import { Download01Icon, File01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"

import {
	useEJournalExportMutation,
	useEJournalManifestsQuery,
	useEJournalPreviewMutation,
} from "../api/use-e-journal"

function currentMonth() {
	const now = new Date()
	const toDateInput = (date: Date) =>
		`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
	const start = toDateInput(new Date(now.getFullYear(), now.getMonth(), 1))
	const end = toDateInput(new Date(now.getFullYear(), now.getMonth() + 1, 0))
	return { start, end }
}

function download(fileName: string, content: string) {
	const blob = new Blob([content], { type: "text/plain;charset=utf-8" })
	const url = URL.createObjectURL(blob)
	const link = document.createElement("a")
	link.href = url
	link.download = fileName
	link.click()
	URL.revokeObjectURL(url)
}

export function EJournalExportButton() {
	const month = currentMonth()
	const [open, setOpen] = useState(false)
	const [periodStart, setPeriodStart] = useState(month.start)
	const [periodEnd, setPeriodEnd] = useState(month.end)
	const [branchId, setBranchId] = useState("")
	const [terminalId, setTerminalId] = useState("")
	const preview = useEJournalPreviewMutation()
	const exportFile = useEJournalExportMutation()
	const manifests = useEJournalManifestsQuery(open)
	const input = {
		periodStart,
		periodEnd,
		branchId: branchId ? Number(branchId) : undefined,
		terminalId: terminalId ? Number(terminalId) : undefined,
	}

	async function inspect() {
		try {
			await preview.mutateAsync(input)
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Unable to validate e-journal sources.")
		}
	}

	async function exportTxt() {
		try {
			const result = await exportFile.mutateAsync(input)
			download(result.manifest.fileName, result.content)
			toast.success(`Downloaded ${result.manifest.fileName}`)
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "E-journal export was blocked.")
		}
	}

	return (
		<>
			<Button type="button" variant="outline" onClick={() => setOpen(true)}>
				<HugeiconsIcon icon={File01Icon} className="mr-2 size-4" />
				E-journal TXT
			</Button>
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
					<DialogHeader>
						<DialogTitle>Complete e-journal TXT export</DialogTitle>
						<DialogDescription>
							Versioned draft layout for accountant/BIR reviewer confirmation. It covers all four
							books, sales documents, adjustments, payments, General Journal, and General Ledger
							lines.
						</DialogDescription>
					</DialogHeader>
					<div className="dark:bg-muted/35 grid gap-3 rounded-lg border bg-slate-50 p-4 md:grid-cols-4">
						<div>
							<Label>From</Label>
							<Input
								className="mt-1.5"
								type="date"
								value={periodStart}
								onChange={event => setPeriodStart(event.target.value)}
							/>
						</div>
						<div>
							<Label>To</Label>
							<Input
								className="mt-1.5"
								type="date"
								value={periodEnd}
								onChange={event => setPeriodEnd(event.target.value)}
							/>
						</div>
						<div>
							<Label>Branch ID</Label>
							<Input
								className="mt-1.5"
								inputMode="numeric"
								placeholder="Workspace branch"
								value={branchId}
								onChange={event => setBranchId(event.target.value.replace(/\D/g, ""))}
							/>
						</div>
						<div>
							<Label>Terminal ID</Label>
							<Input
								className="mt-1.5"
								inputMode="numeric"
								placeholder="All terminals"
								value={terminalId}
								onChange={event => setTerminalId(event.target.value.replace(/\D/g, ""))}
							/>
						</div>
					</div>
					{preview.data ? (
						<div
							className={
								preview.data.issues.length
									? "rounded-lg border border-red-200 bg-red-50 p-4 dark:border-red-800 dark:bg-red-950/40"
									: "rounded-lg border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-800 dark:bg-emerald-950/40"
							}
						>
							<div className="flex flex-wrap items-center gap-2">
								<Badge variant={preview.data.issues.length ? "destructive" : "default"}>
									{preview.data.issues.length ? "Export blocked" : "Validated"}
								</Badge>
								<span className="text-sm">
									{preview.data.sourceCount} source rows · {preview.data.journalLineCount} journal
									lines
								</span>
							</div>
							{preview.data.issues.length ? (
								<ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
									{preview.data.issues.map(issue => (
										<li key={`${issue.code}-${issue.recordId}`}>{issue.message}</li>
									))}
								</ul>
							) : (
								<p className="mt-2 text-sm">
									Checksum preview:{" "}
									<span className="font-mono text-xs">{preview.data.checksum}</span>
								</p>
							)}
						</div>
					) : (
						<p className="text-muted-foreground text-sm">
							Validate the scope before downloading. Exports are blocked for missing original
							documents and unbalanced GL entries.
						</p>
					)}
					<div className="rounded-lg border p-3">
						<div className="flex items-center justify-between">
							<div>
								<div className="text-sm font-medium">Saved manifest history</div>
								<div className="text-muted-foreground text-xs">
									Raw TXT content is not retained in the database.
								</div>
							</div>
							<Badge variant="outline">{manifests.data?.length ?? 0}</Badge>
						</div>
						{manifests.data?.length ? (
							<div className="mt-3 space-y-2">
								{manifests.data.slice(0, 3).map(manifest => (
									<div
										key={manifest.id}
										className="flex flex-wrap justify-between gap-1 border-t pt-2 text-xs"
									>
										<span>{manifest.fileName}</span>
										<span>
											{manifest.sourceCount} rows · {manifest.checksum.slice(0, 12)}
										</span>
									</div>
								))}
							</div>
						) : null}
					</div>
					<DialogFooter>
						<Button type="button" variant="outline" onClick={() => setOpen(false)}>
							Cancel
						</Button>
						<Button type="button" variant="outline" onClick={inspect} disabled={preview.isPending}>
							{preview.isPending ? "Validating…" : "Validate scope"}
						</Button>
						<Button
							type="button"
							onClick={exportTxt}
							disabled={exportFile.isPending || Boolean(preview.data?.issues.length)}
						>
							<HugeiconsIcon icon={Download01Icon} className="mr-2 size-4" />
							{exportFile.isPending ? "Preparing…" : "Download .txt"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	)
}
