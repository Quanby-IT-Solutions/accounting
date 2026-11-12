"use client"

import { useEffect, useId, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"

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
import { getApiErrorMessage } from "@/core/lib/api-error"
import { orpc } from "@/services/orpc/client"
import { invalidateAccountingPostingQueries } from "@/features/accounting-engine/lib/invalidate-accounting-posting-queries"

export const CASCADE_ENTITY_TYPES = [
	"sales_invoice",
	"sales_payment",
	"ap_supplier_invoice",
	"ap_voucher",
	"ap_purchase_order",
	"sales_return",
	"refund_transaction",
	"sales_discount",
	"void_transaction",
	"billing_record",
	"looseleaf_source_document",
	"gl_journal_entry",
	"customer",
] as const

export type CascadeEntityType = (typeof CASCADE_ENTITY_TYPES)[number]

export interface CascadeDeleteTarget {
	entityType: CascadeEntityType
	id: string
}

type CascadePreview = {
	entityType: CascadeEntityType
	entityId: string
	documentNumber: string
	label: string
	blocked: boolean
	blockReason: string | null
	confirmationRequired: boolean
	resolvedFrom: {
		entityType: CascadeEntityType
		entityId: string
		documentNumber: string | null
	} | null
	warnings: Array<{ code: string; message: string }>
	notes: string[]
	references: Array<{
		entityType: string
		entityId: string
		documentNumber: string
		description: string
	}>
	rows: Array<{
		table: string
		id: string
		documentNumber: string | null
		description: string
	}>
}

export function useCascadeDeleteController(options?: {
	onDeleted?: (target: CascadeDeleteTarget) => void
}) {
	const [target, setTarget] = useState<CascadeDeleteTarget | null>(null)
	return {
		open: (next: CascadeDeleteTarget) => setTarget(next),
		dialog: (
			<CascadeDeleteDialog
				target={target}
				onOpenChange={open => {
					if (!open) setTarget(null)
				}}
				onDeleted={deleted => {
					options?.onDeleted?.(deleted)
					setTarget(null)
				}}
			/>
		),
	}
}

export function CascadeDeleteDialog({
	target,
	onOpenChange,
	onDeleted,
}: {
	target: CascadeDeleteTarget | null
	onOpenChange: (open: boolean) => void
	onDeleted?: (target: CascadeDeleteTarget) => void
}) {
	const queryClient = useQueryClient()
	const confirmationId = useId()
	const warningId = useId()
	const statusId = useId()
	const [confirmation, setConfirmation] = useState("")
	const [preview, setPreview] = useState<CascadePreview | null>(null)
	const [error, setError] = useState<string | null>(null)
	const previewMutation = useMutation(orpc.accountingEngine.previewCascadeDelete.mutationOptions())
	const deleteMutation = useMutation(orpc.accountingEngine.commitCascadeDelete.mutationOptions())
	const requestKey = target ? `${target.entityType}:${target.id}` : ""

	useEffect(() => {
		setConfirmation("")
		setPreview(null)
		setError(null)
		if (!target) return
		let cancelled = false
		previewMutation.mutate(target, {
			onSuccess: result => {
				if (!cancelled) setPreview(result)
			},
			onError: failure => {
				if (!cancelled) setError(getApiErrorMessage(failure, "Could not preview this delete."))
			},
		})
		return () => {
			cancelled = true
		}
		// The preview is keyed by the record being deleted.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [requestKey])

	const loading = Boolean(target) && !preview && !error
	const confirmationRequired = Boolean(preview?.confirmationRequired)
	const confirmationMatches =
		!confirmationRequired || confirmation.trim() === (preview?.documentNumber ?? "")
	const canDelete = Boolean(
		preview &&
		!preview.blocked &&
		preview.rows.length > 0 &&
		confirmationMatches &&
		!deleteMutation.isPending
	)

	async function confirmDelete() {
		if (!target || !preview || !canDelete) return
		setError(null)
		try {
			await deleteMutation.mutateAsync({
				entityType: target.entityType,
				id: target.id,
				confirmationDocumentNumber: confirmationRequired ? confirmation.trim() : undefined,
			})
			await invalidateAccountingPostingQueries(queryClient)
			await Promise.all(
				[
					orpc.discounts.key(),
					orpc.voidTransactions.key(),
					orpc.refundTransactions.key(),
					orpc.salesReturns.key(),
					orpc.billingRecords.key(),
					orpc.billingCollections.key(),
				].map(queryKey => queryClient.invalidateQueries({ queryKey }))
			)
			onDeleted?.(target)
		} catch (failure) {
			setError(getApiErrorMessage(failure, "Could not delete this record."))
		}
	}

	return (
		<Dialog open={target !== null} onOpenChange={onOpenChange}>
			<DialogContent className="bg-background sm:max-w-lg" aria-describedby={statusId}>
				<DialogHeader>
					<DialogTitle>Delete record</DialogTitle>
					<DialogDescription id={statusId}>
						{preview
							? `${preview.label} and the records created from it will be permanently removed.`
							: "Checking what this delete will remove."}
					</DialogDescription>
				</DialogHeader>
				<div className="grid gap-3" aria-busy={loading || deleteMutation.isPending}>
					{loading ? <p className="text-muted-foreground">Checking related records…</p> : null}
					{error ? (
						<div role="alert" className="border-border bg-muted grid gap-2 rounded-lg border p-3">
							<p className="text-destructive">{error}</p>
							{!preview && target ? (
								<Button
									type="button"
									variant="outline"
									onClick={() => {
										setError(null)
										previewMutation.mutate(target, {
											onSuccess: result => setPreview(result),
											onError: failure =>
												setError(getApiErrorMessage(failure, "Could not preview this delete.")),
										})
									}}
								>
									Try again
								</Button>
							) : null}
						</div>
					) : null}
					{preview?.resolvedFrom ? (
						<p>
							This generated record is removed by deleting {preview.label}. The book or journal row
							is not removed on its own.
						</p>
					) : null}
					{preview?.blocked ? (
						<div className="grid gap-2">
							<p role="alert">{preview.blockReason}</p>
							{preview.references.length ? (
								<ul className="grid gap-1" aria-label="Records using this customer">
									{preview.references.map(reference => (
										<li key={`${reference.entityType}-${reference.entityId}`}>
											{reference.description}
										</li>
									))}
								</ul>
							) : null}
						</div>
					) : null}
					{preview && !preview.blocked && preview.rows.length === 0 ? (
						<p className="text-muted-foreground">Nothing related was found to remove.</p>
					) : null}
					{preview && preview.rows.length > 0 ? (
						<ul
							className="border-border grid max-h-64 gap-2 overflow-y-auto rounded-lg border p-3"
							aria-label="Records that will be removed"
						>
							{preview.rows.map(row => (
								<li key={`${row.table}-${row.id}`}>
									<span className="font-medium">{row.description}</span>
									{row.documentNumber ? (
										<span className="text-muted-foreground"> {row.documentNumber}</span>
									) : null}
								</li>
							))}
						</ul>
					) : null}
					{preview?.notes.length ? (
						<ul className="text-muted-foreground grid gap-1" aria-label="Notes">
							{preview.notes.map(note => (
								<li key={note}>{note}</li>
							))}
						</ul>
					) : null}
					{preview && preview.warnings.length > 0 ? (
						<ul id={warningId} className="grid gap-2" aria-label="Warnings">
							{preview.warnings.map(warning => (
								<li key={warning.code} role="alert" className="border-border rounded-lg border p-3">
									{warning.message}
								</li>
							))}
						</ul>
					) : null}
					{confirmationRequired && preview ? (
						<div className="grid gap-2">
							<Label htmlFor={confirmationId}>Type {preview.documentNumber} to confirm</Label>
							<Input
								id={confirmationId}
								value={confirmation}
								autoComplete="off"
								autoFocus
								aria-describedby={warningId}
								onChange={event => setConfirmation(event.target.value)}
							/>
						</div>
					) : null}
				</div>
				<DialogFooter>
					<Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
						Cancel
					</Button>
					{preview && !preview.blocked ? (
						<Button
							type="button"
							variant="destructive"
							disabled={!canDelete}
							onClick={() => void confirmDelete()}
						>
							{deleteMutation.isPending ? "Deleting…" : "Delete permanently"}
						</Button>
					) : null}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	)
}
