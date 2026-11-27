"use client"

import { useState } from "react"

import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/core/components/ui/alert-dialog"

export type BirFormConfirmRequest = {
	title: string
	description: string
	confirmLabel: string
	destructive?: boolean
	run: () => Promise<void>
}

/**
 * Confirms a BIR form action without a native browser alert. The request stays open while
 * `run` is in flight so the dialog can show progress and cannot be dismissed mid-request.
 */
export function BirFormConfirmDialog({
	request,
	onClose,
}: {
	request: BirFormConfirmRequest | null
	onClose: () => void
}) {
	const [isConfirming, setIsConfirming] = useState(false)

	async function confirm() {
		if (!request) return
		setIsConfirming(true)
		try {
			await request.run()
		} finally {
			setIsConfirming(false)
			onClose()
		}
	}

	return (
		<AlertDialog
			open={Boolean(request)}
			onOpenChange={open => {
				if (!open && !isConfirming) onClose()
			}}
		>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>{request?.title}</AlertDialogTitle>
					<AlertDialogDescription>{request?.description}</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel disabled={isConfirming}>Cancel</AlertDialogCancel>
					<AlertDialogAction
						variant={request?.destructive ? "destructive" : "default"}
						disabled={isConfirming}
						onClick={event => {
							event.preventDefault()
							void confirm()
						}}
					>
						{isConfirming ? "Working…" : request?.confirmLabel}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	)
}
