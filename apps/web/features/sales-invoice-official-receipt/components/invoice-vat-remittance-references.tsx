"use client"

import { useState, type FormEvent } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import type { VatOnLocalSalesRemittance, VatRemittanceReferences } from "@repo/contracts"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { orpc } from "@/services/orpc/client"

type Props = {
	invoiceId: number
	remittance: Exclude<VatOnLocalSalesRemittance, "seller_b2c">
	canEdit: boolean
}

const fields = {
	buyer_goods_ecozone: [{ key: "form0605Reference", label: "BIR Form 0605 reference" }],
	buyer_withholding: [
		{ key: "form1600VtReference", label: "BIR Form 1600-VT reference" },
		{ key: "form2307Reference", label: "BIR Form 2307 reference" },
	],
} satisfies Record<Props["remittance"], { key: keyof VatRemittanceReferences; label: string }[]>

export function InvoiceVatRemittanceReferences({ invoiceId, remittance, canEdit }: Props) {
	const queryClient = useQueryClient()
	const options = orpc.salesInvoices.getVatRemittanceReferences.queryOptions({
		input: { id: invoiceId },
	})
	const saved = useQuery({ ...options, retry: false })
	const [draft, setDraft] = useState<VatRemittanceReferences | null>(null)
	const values = draft ?? saved.data ?? {}
	const update = useMutation({
		mutationFn: (references: VatRemittanceReferences) =>
			orpc.salesInvoices.saveVatRemittanceReferences.call(
				{ id: invoiceId, references },
				{ context: { idempotencyKey: crypto.randomUUID() } }
			),
		onSuccess: references => {
			queryClient.setQueryData(options.queryKey, references)
			setDraft(null)
		},
	})

	function submit(event: FormEvent) {
		event.preventDefault()
		if (canEdit && draft && !update.isPending && navigator.onLine) update.mutate(draft)
	}

	return (
		<section
			aria-labelledby="vat-remittance-references-title"
			className="space-y-3 rounded-lg border p-3"
		>
			<h3 id="vat-remittance-references-title" className="text-sm font-semibold">
				Buyer VAT remittance
			</h3>
			{saved.isPending ? (
				<p role="status" className="text-muted-foreground text-sm">
					Loading references…
				</p>
			) : saved.isError ? (
				<div className="space-y-2">
					<p role="alert" className="text-destructive text-sm">
						{getApiErrorMessage(saved.error, "Could not load VAT remittance references.")}
					</p>
					<Button type="button" variant="outline" size="sm" onClick={() => void saved.refetch()}>
						Retry
					</Button>
				</div>
			) : (
				<form onSubmit={submit} className="space-y-3">
					{fields[remittance].map(({ key, label }) => (
						<div key={key} className="space-y-1.5">
							<Label htmlFor={key}>{label}</Label>
							<Input
								id={key}
								placeholder="Optional"
								maxLength={100}
								value={values[key] ?? ""}
								disabled={!canEdit || update.isPending}
								onChange={event => {
									update.reset()
									setDraft({ ...values, [key]: event.target.value })
								}}
							/>
						</div>
					))}
					{canEdit ? (
						<Button type="submit" size="sm" variant="outline" disabled={!draft || update.isPending}>
							{update.isPending ? "Saving…" : "Save references"}
						</Button>
					) : null}
					{update.isSuccess ? (
						<p role="status" className="text-sm">
							References saved.
						</p>
					) : null}
					{update.isError ? (
						<p role="alert" className="text-destructive text-sm">
							{getApiErrorMessage(update.error, "Could not save VAT remittance references.")}
						</p>
					) : null}
				</form>
			)}
		</section>
	)
}
