"use client"

import { useEffect, useRef, useState } from "react"

import { Button } from "@/core/components/ui/button"
import { useBranchWorkspaces } from "@/features/branch-workspaces/components/branch-workspaces-provider"

import { downloadVerifiedExport, type ExportMode } from "./download-export"

type ExportFeedback = { message: string; error?: boolean; sha256?: string }

export function TaxpayerExport() {
	const workspace = useBranchWorkspaces()
	const [downloading, setDownloading] = useState<ExportMode | null>(null)
	const [feedback, setFeedback] = useState<ExportFeedback>()
	const request = useRef<AbortController | null>(null)
	const canExport = workspace.isAdmin && workspace.branchId === null && !workspace.isSwitching

	useEffect(() => () => request.current?.abort(), [])

	async function download(mode: ExportMode) {
		if (!canExport || request.current) return
		const controller = new AbortController()
		request.current = controller
		setDownloading(mode)
		setFeedback(undefined)
		try {
			const endpoint =
				mode === "records" ? "/api/v1/taxpayer-export?mode=records" : "/api/v1/taxpayer-export"
			const response = await fetch(endpoint, {
				method: "POST",
				cache: "no-store",
				credentials: "same-origin",
				headers: { Accept: "application/json" },
				signal: controller.signal,
			})
			const sha256 = await downloadVerifiedExport(response, mode, controller.signal)
			setFeedback({
				message:
					mode === "records"
						? "Invoice records JSON downloaded and verified."
						: "Taxpayer export with archived PDFs downloaded and verified.",
				sha256,
			})
		} catch (error) {
			if (!controller.signal.aborted) {
				setFeedback({
					message: error instanceof Error ? error.message : "The export could not be prepared.",
					error: true,
				})
			}
		} finally {
			request.current = null
			if (!controller.signal.aborted) setDownloading(null)
		}
	}

	return (
		<main className="mx-auto w-full max-w-4xl space-y-6 p-4 sm:p-6">
			<header className="space-y-1">
				<h1 className="text-2xl font-semibold tracking-tight">Taxpayer Data Export</h1>
				<p className="text-muted-foreground text-sm">
					Download invoice records for all branches of the active company.
				</p>
			</header>
			<section className="space-y-4 rounded-xl border p-4 sm:p-5">
				<h2 className="font-semibold">Company export</h2>
				<p className="text-muted-foreground text-sm">
					The records export includes invoice data and document metadata. The full export also
					includes archived PDFs and requires all archived originals to be available.
				</p>
				{!workspace.isAdmin ? (
					<p className="text-sm">Company administrator access is required.</p>
				) : workspace.branchId !== null ? (
					<Button
						type="button"
						onClick={() => workspace.switchTo(null)}
						disabled={workspace.isSwitching}
					>
						Switch to All branches
					</Button>
				) : (
					<div className="flex flex-wrap gap-2">
						<Button
							type="button"
							onClick={() => void download("records")}
							disabled={!canExport || downloading !== null}
						>
							{downloading === "records" ? "Preparing records…" : "Download invoice records (JSON)"}
						</Button>
						<Button
							type="button"
							variant="outline"
							onClick={() => void download("archive")}
							disabled={!canExport || downloading !== null}
						>
							{downloading === "archive" ? "Preparing archive…" : "Download with archived PDFs"}
						</Button>
					</div>
				)}
				{feedback ? (
					<p
						role={feedback.error ? "alert" : "status"}
						className={feedback.error ? "text-destructive text-sm" : "text-sm"}
					>
						{feedback.message}
					</p>
				) : null}
				{feedback?.sha256 ? (
					<p className="text-muted-foreground text-sm break-all">
						SHA-256 <code>{feedback.sha256}</code>
					</p>
				) : null}
			</section>
		</main>
	)
}
