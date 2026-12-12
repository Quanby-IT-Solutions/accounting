import { useEffect, useRef, useState } from "react"

import { Button } from "@/core/components/ui/button"
import { downloadVerifiedExport, type ExportMode } from "@/features/taxpayer-export/download-export"

export function CompanyExport({ companyId }: { companyId: string }) {
	const request = useRef<AbortController | null>(null)
	const [preparing, setPreparing] = useState<ExportMode | null>(null)
	const [feedback, setFeedback] = useState<{ error: boolean; message: string }>()

	useEffect(() => () => request.current?.abort(), [])

	async function download(mode: ExportMode) {
		if (request.current || !navigator.onLine || document.visibilityState !== "visible") return
		const controller = new AbortController()
		request.current = controller
		setPreparing(mode)
		setFeedback(undefined)
		try {
			const query = new URLSearchParams({ companyId, mode })
			const response = await fetch(`/api/v1/bir-monitoring/export?${query}`, {
				cache: "no-store",
				credentials: "same-origin",
				redirect: "error",
				signal: controller.signal,
			})
			await downloadVerifiedExport(response, mode, controller.signal)
			setFeedback({ error: false, message: "Company export downloaded and checksum verified." })
		} catch (error) {
			if (!controller.signal.aborted) {
				setFeedback({
					error: true,
					message: error instanceof Error ? error.message : "The export could not be prepared.",
				})
			}
		} finally {
			request.current = null
			if (!controller.signal.aborted) setPreparing(null)
		}
	}

	return (
		<section aria-label="Company exports" className="space-y-3 rounded-lg border p-4">
			<p className="text-muted-foreground text-sm">
				Exports cover all branches and available years for the selected company.
			</p>
			<div className="flex flex-wrap gap-2">
				<Button
					variant="outline"
					disabled={Boolean(preparing)}
					onClick={() => void download("records")}
				>
					{preparing === "records" ? "Preparing records…" : "Download company records (JSON)"}
				</Button>
				<Button
					variant="outline"
					disabled={Boolean(preparing)}
					onClick={() => void download("archive")}
				>
					{preparing === "archive" ? "Preparing archive…" : "Download with archived PDFs"}
				</Button>
			</div>
			{feedback ? (
				<p role={feedback.error ? "alert" : "status"} className="text-sm">
					{feedback.message}
				</p>
			) : null}
		</section>
	)
}
