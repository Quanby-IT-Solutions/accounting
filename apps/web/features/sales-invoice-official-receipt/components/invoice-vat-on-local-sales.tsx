import {
	VatOnLocalSalesRemittanceSchema,
	type VatOnLocalSalesRemittance,
	type VatOnLocalSalesSummary,
} from "@repo/contracts"

import { Label } from "@/core/components/ui/label"

const remittances = {
	buyer_goods_ecozone: {
		label: "Business buyer · goods from an ecozone or freeport",
		note: "The buyer remits VAT using BIR Form 0605.",
	},
	buyer_withholding: {
		label: "Business buyer · services or BOI purchase",
		note: "The buyer remits VAT using BIR Form 1600-VT and provides Form 2307.",
	},
	seller_b2c: {
		label: "Consumer · seller remits VAT",
		note: "The seller collects and remits VAT on this consumer sale.",
	},
} satisfies Record<VatOnLocalSalesRemittance, { label: string; note: string }>

export function InvoiceLocalSalesTreatment({
	value,
	onChange,
	disabled,
	eligible = true,
	buyerType = null,
}: {
	value: VatOnLocalSalesRemittance | null
	onChange: (value: VatOnLocalSalesRemittance | null) => void
	disabled?: boolean
	eligible?: boolean
	buyerType?: "business" | "consumer" | null
}) {
	const buyerMismatch =
		value !== null && buyerType !== null && (value === "seller_b2c") !== (buyerType === "consumer")
	return (
		<div className="min-w-0 space-y-2">
			<Label htmlFor="invoice-local-sales-vat">VAT on Local Sales</Label>
			<select
				id="invoice-local-sales-vat"
				aria-describedby="invoice-local-sales-vat-help"
				className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm disabled:opacity-50"
				disabled={disabled}
				value={value ?? ""}
				onChange={event => {
					const parsed = VatOnLocalSalesRemittanceSchema.safeParse(event.target.value)
					onChange(parsed.success ? parsed.data : null)
				}}
			>
				<option value="">Ordinary sales</option>
				{VatOnLocalSalesRemittanceSchema.options.map(remittance => (
					<option
						key={remittance}
						value={remittance}
						disabled={
							!eligible ||
							(buyerType !== null && (remittance === "seller_b2c") !== (buyerType === "consumer"))
						}
					>
						{remittances[remittance].label}
					</option>
				))}
			</select>
			<p id="invoice-local-sales-vat-help" className="text-muted-foreground text-xs">
				{!eligible
					? "Review the seller’s RBE registration or choose Ordinary sales."
					: buyerMismatch
						? "Choose a remittance method that matches the buyer’s customer type."
						: value
							? remittances[value].note
							: "Choose a remittance method only for a qualifying domestic sale from a registered activity."}
			</p>
		</div>
	)
}

const currency = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" })

function formatMoney(value: string) {
	const [integer, fraction = ""] = value.split(".")
	return currency
		.formatToParts(BigInt(integer!))
		.map(part => (part.type === "fraction" ? fraction.padEnd(2, "0") : part.value))
		.join("")
}

export function InvoiceLocalSalesSummary({
	totals,
	exempt,
	zeroRated,
}: {
	totals: VatOnLocalSalesSummary
	exempt: string
	zeroRated: string
}) {
	const rows: [string, string][] = [
		["VATable local sales", totals.taxableSales],
		["VAT on Local Sales (12%)", totals.vatAmount],
		["VAT-exempt sales", exempt],
		["Zero-rated sales", zeroRated],
		["Gross transaction value", totals.grossTransactionValue],
	]
	return (
		<dl data-testid="invoice-vat-on-local-sales-totals" className="divide-y">
			{rows.map(([label, value]) => (
				<div key={label} className="flex items-start justify-between gap-4 px-4 py-3">
					<dt className="text-sm font-medium">
						{label}
						{label === "VAT on Local Sales (12%)" ? (
							<span className="text-muted-foreground mt-1 block text-xs font-normal">
								{remittances[totals.remittance].note}
							</span>
						) : null}
					</dt>
					<dd className="shrink-0 tabular-nums">{formatMoney(value)}</dd>
				</div>
			))}
			<div className="bg-primary/5 flex items-center justify-between gap-4 px-4 py-4">
				<dt className="text-base font-bold">Amount due to seller</dt>
				<dd className="text-primary text-lg font-bold tabular-nums">
					{formatMoney(totals.amountDueToSeller)}
				</dd>
			</div>
		</dl>
	)
}
