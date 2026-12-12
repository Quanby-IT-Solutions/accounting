"use client"

import { useEffect, useState } from "react"

import { Button, buttonVariants } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/core/components/ui/dialog"
import { getApiUrl } from "@/core/lib/utils"

type WorkspaceIdentity = { companyId: string; userId: string }

export function CreditMemoTemplatePreview(identity: WorkspaceIdentity) {
	const [open, setOpen] = useState(false)

	return (
		<Dialog open={open} onOpenChange={setOpen}>
			<DialogTrigger
				aria-label="View Credit Memo template"
				render={<Button type="button" variant="outline" />}
			>
				View template
			</DialogTrigger>
			<DialogContent className="flex h-[92dvh] flex-col overflow-hidden sm:max-w-4xl">
				<DialogHeader>
					<DialogTitle>Credit Memo template</DialogTitle>
					<DialogDescription>
						The final Quanby layout shown with example transaction data.
					</DialogDescription>
				</DialogHeader>
				{open && <CreditMemoTemplatePdf {...identity} />}
			</DialogContent>
		</Dialog>
	)
}

function CreditMemoTemplatePdf({ companyId, userId }: WorkspaceIdentity) {
	const [url, setUrl] = useState<string>()
	const [failed, setFailed] = useState(false)
	const [attempt, setAttempt] = useState(0)

	useEffect(() => {
		const controller = new AbortController()
		let objectUrl: string | undefined

		async function load() {
			try {
				const response = await fetch(
					`${getApiUrl()}/adjustment-documents/credit-memo-template.pdf`,
					{
						cache: "no-store",
						credentials: "include",
						headers: {
							"Accept": "application/pdf",
							"x-workspace-company-id": companyId,
							"x-workspace-user-id": userId,
						},
						signal: controller.signal,
					}
				)
				if (
					!response.ok ||
					!response.headers.get("Content-Type")?.startsWith("application/pdf") ||
					response.headers.get("X-QAcctg-Offline-Data") === "1"
				) {
					setFailed(true)
					return
				}
				const pdf = await response.blob()
				if (controller.signal.aborted) return
				objectUrl = URL.createObjectURL(pdf)
				setUrl(objectUrl)
			} catch {
				if (!controller.signal.aborted) setFailed(true)
			}
		}

		void load()
		return () => {
			controller.abort()
			if (objectUrl) URL.revokeObjectURL(objectUrl)
		}
	}, [attempt, companyId, userId])

	if (url) {
		return (
			<>
				<div className="flex justify-end">
					<a
						className={buttonVariants({ variant: "outline" })}
						href={url}
						download="credit-memo-template.pdf"
					>
						Download template PDF
					</a>
				</div>
				<iframe
					className="min-h-0 w-full flex-1 rounded-lg border bg-white"
					src={`${url}#view=Fit&zoom=page-fit`}
					title="Quanby Credit Memo template PDF"
				/>
			</>
		)
	}

	if (failed) {
		return (
			<div className="m-auto space-y-3 text-center">
				<p role="alert">Could not load the Credit Memo template.</p>
				<Button
					type="button"
					variant="outline"
					onClick={() => {
						setFailed(false)
						setAttempt(previous => previous + 1)
					}}
				>
					Retry preview
				</Button>
			</div>
		)
	}

	return (
		<p className="text-muted-foreground m-auto" role="status">
			Loading Credit Memo template…
		</p>
	)
}
