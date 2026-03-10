"use client"

import { useEffect, useState } from "react"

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
import { Input } from "@/core/components/ui/input"

interface UserDeleteDialogProps {
	open: boolean
	onOpenChange: (open: boolean) => void
	userName?: string
	isPending?: boolean
	onConfirm: () => Promise<void> | void
}

export function UserDeleteDialog({
	open,
	onOpenChange,
	userName,
	isPending,
	onConfirm,
}: UserDeleteDialogProps) {
	const [confirmText, setConfirmText] = useState("")
	const confirmationKeyword = "DELETE"
	const canDelete = confirmText.trim().toUpperCase() === confirmationKeyword && !isPending

	useEffect(() => {
		if (!open) {
			setConfirmText("")
		}
	}, [open])

	return (
		<AlertDialog open={open} onOpenChange={onOpenChange}>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>Delete user</AlertDialogTitle>
					<AlertDialogDescription>
						This will permanently remove <strong>{userName ?? "this user"}</strong>. This action cannot be undone.
					</AlertDialogDescription>
				</AlertDialogHeader>
				<div className="grid gap-2">
					<p className="text-xs text-muted-foreground">
						Type <span className="font-mono font-semibold">{confirmationKeyword}</span> to confirm.
					</p>
					<Input
						value={confirmText}
						onChange={e => setConfirmText(e.target.value)}
						placeholder={`Type ${confirmationKeyword}`}
						disabled={isPending}
					/>
				</div>
				<AlertDialogFooter>
					<AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
					<AlertDialogAction
						className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
						onClick={onConfirm}
						disabled={!canDelete}
					>
						{isPending ? "Deleting..." : "Delete"}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	)
}
