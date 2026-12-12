"use client"

import { useState, type ReactNode } from "react"
import { toast } from "sonner"

import { Button } from "@/core/components/ui/button"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { getApiUrl } from "@/core/lib/utils"

export function AccountingPdfButton({
	path,
	filename,
	children,
	variant = "outline",
}: {
	path: string
	filename: string
	children: ReactNode
	variant?: "outline" | "ghost"
}) {
	const [pending, setPending] = useState(false)
	async function download() {
		setPending(true)
		try {
			const response = await fetch(`${getApiUrl()}${path}`, {
				credentials: "include",
				cache: "no-store",
			})
			if (!response.ok || !response.headers.get("content-type")?.includes("application/pdf")) {
				const problem = await response.json().catch(() => null)
				throw new Error(getApiErrorMessage(problem, "The PDF could not be downloaded."))
			}
			const url = URL.createObjectURL(await response.blob())
			const link = document.createElement("a")
			link.href = url
			link.download = filename
			link.click()
			window.setTimeout(() => URL.revokeObjectURL(url), 1000)
		} catch (error) {
			toast.error(getApiErrorMessage(error, "The PDF could not be downloaded."))
		} finally {
			setPending(false)
		}
	}
	return (
		<Button
			type="button"
			size="sm"
			variant={variant}
			disabled={pending}
			onClick={() => void download()}
		>
			{pending ? "Preparing PDF…" : children}
		</Button>
	)
}
