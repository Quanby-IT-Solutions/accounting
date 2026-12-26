import { ArrowUpRight01Icon, Cancel01Icon, QrCodeIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import type { VatOnLocalSalesRemittance } from "@repo/contracts"

import { BrandArtwork } from "@/core/components/brand/qaccounting-brand"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Card,
	CardAction,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@/core/components/ui/card"
import { Separator } from "@/core/components/ui/separator"
import { cn } from "@/core/lib/utils"

import { InvoiceCardQr } from "./invoice-card-qr"
import { InvoiceCollections, type InvoiceCollectionsProps } from "./invoice-collections"
import styles from "./invoice-review-card.module.css"
import { InvoiceVatRemittanceReferences } from "./invoice-vat-remittance-references"

type InvoiceReviewCardProps = {
	invoiceNumber: string
	qrInvoiceId?: number
	/** An issued invoice's code opens its public copy; any other keeps the staff code. */
	qrIssued?: boolean
	customerName: string
	statusLabel: string
	creditLabel?: string
	/** Posted credit memos on this invoice. */
	credited?: string
	paid: boolean
	issued: string
	issuedLabel?: string
	total: string
	totalLabel?: string
	balance: string
	delivery: string
	viewedVia?: string
	salesChannel?: "online" | "physical" | null
	collections?: InvoiceCollectionsProps
	vatRemittance?: {
		invoiceId: number
		remittance: Exclude<VatOnLocalSalesRemittance, "seller_b2c">
		canEdit: boolean
	}
	onClose: () => void
	onOpenInvoice: () => void
	/** Set only for a draft that is ready to post. */
	onPost?: () => void
	posting?: boolean
	onViewQr?: () => void
}

export function InvoiceReviewCard({
	invoiceNumber,
	qrInvoiceId,
	qrIssued = false,
	customerName,
	statusLabel,
	creditLabel,
	credited,
	paid,
	issued,
	issuedLabel = "Issued",
	total,
	totalLabel = "Total",
	balance,
	delivery,
	viewedVia,
	salesChannel,
	collections,
	vatRemittance,
	onClose,
	onOpenInvoice,
	onPost,
	posting = false,
	onViewQr,
}: InvoiceReviewCardProps) {
	return (
		<Card
			role="complementary"
			aria-label="Invoice details"
			className="gap-0 rounded-xl py-0 shadow-none"
		>
			<CardHeader className="bg-muted/35 items-center gap-2 px-4 py-2.5 backdrop-blur-sm">
				<CardTitle className="text-sm">Invoice details</CardTitle>
				<CardAction className="self-center">
					<Button
						type="button"
						variant="ghost"
						size="icon-sm"
						aria-label="Close invoice details"
						onClick={onClose}
					>
						<HugeiconsIcon icon={Cancel01Icon} aria-hidden="true" />
					</Button>
				</CardAction>
			</CardHeader>
			<Separator />
			<CardContent data-invoice-review-content="" className="grid gap-4 px-4 py-4">
				<div className="grid justify-items-start gap-1.5">
					<p className="text-lg leading-tight font-semibold tracking-tight wrap-break-word">
						{invoiceNumber}
					</p>
					<CardDescription className="wrap-break-word">{customerName}</CardDescription>
					<div className="mt-0.5 flex flex-wrap gap-1.5">
						<Badge variant="outline" className="capitalize">
							{paid ? (
								<span
									aria-hidden="true"
									className="size-1.5 rounded-full bg-[var(--brand-verified)]"
								/>
							) : null}
							{statusLabel}
						</Badge>
						{creditLabel ? <Badge variant="secondary">{creditLabel}</Badge> : null}
					</div>
				</div>
				<Separator />
				<dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2.5">
					<dt className="text-muted-foreground">{issuedLabel}</dt>
					<dd className="text-right tabular-nums">{issued}</dd>
					<dt className="text-muted-foreground">{totalLabel}</dt>
					<dd className="text-right font-semibold tabular-nums">{total}</dd>
					{credited ? (
						<>
							<dt className="text-muted-foreground">Credited</dt>
							<dd className="text-right tabular-nums">{credited}</dd>
						</>
					) : null}
					<dt className="text-muted-foreground">Balance</dt>
					<dd className="text-right font-semibold tabular-nums">{balance}</dd>
					<dt className="text-muted-foreground">Email delivery</dt>
					<dd className="text-right wrap-break-word">{delivery}</dd>
					{viewedVia ? (
						<>
							<dt className="text-muted-foreground">Invoice viewed</dt>
							<dd className="text-right wrap-break-word">{viewedVia}</dd>
						</>
					) : null}
					{salesChannel ? (
						<>
							<dt className="text-muted-foreground">Sales channel</dt>
							<dd className="text-right">
								{salesChannel === "online" ? "Online store" : "Physical store"}
							</dd>
						</>
					) : null}
				</dl>
				<div
					className={cn(
						"grid items-center gap-3 rounded-lg bg-[color-mix(in_srgb,var(--brand-verified)_8%,var(--card))] p-3",
						qrInvoiceId ? "grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]" : "justify-items-center"
					)}
				>
					<Button
						type="button"
						variant="ghost"
						aria-label={`Preview invoice ${invoiceNumber}`}
						className="h-auto w-full max-w-36 justify-self-center rounded-lg p-0 hover:bg-transparent"
						onClick={onOpenInvoice}
					>
						<span
							className="block w-full drop-shadow-[0_2px_3px_rgb(11_60_47_/_0.16)]"
							aria-hidden="true"
						>
							<span
								className={cn(
									styles.receiptPaper,
									"bg-background grid aspect-square w-full content-between px-[9%] py-[11%]"
								)}
							>
								<BrandArtwork className="w-4/5 max-w-24 justify-self-center" decorative />
								<span className="grid gap-y-1.5 pb-1">
									<span className="bg-muted-foreground/15 h-1.5 w-full rounded-full" />
									<span className="bg-muted-foreground/15 h-1.5 w-2/5 rounded-full" />
									{["w-3/5", "w-2/5", "w-3/5"].map((width, index) => (
										<span key={index} className="flex items-center justify-between gap-2">
											<span className={cn("bg-muted-foreground/15 h-1.5 rounded-full", width)} />
											<span className="bg-muted-foreground/15 h-1.5 w-1/5 rounded-full" />
										</span>
									))}
								</span>
							</span>
						</span>
					</Button>
					{qrInvoiceId ? (
						<div className="grid min-w-0 justify-items-center gap-1.5 border-l pl-3">
							<InvoiceCardQr
								key={qrInvoiceId}
								invoiceId={qrInvoiceId}
								label={invoiceNumber}
								issued={qrIssued}
							/>
						</div>
					) : null}
				</div>
			</CardContent>
			<CardFooter className="grid gap-3 bg-transparent p-5 [&>button]:h-11">
				{onPost ? (
					<Button type="button" disabled={posting} onClick={onPost}>
						{posting ? "Posting…" : "Post invoice"}
					</Button>
				) : null}
				<Button type="button" variant="outline" onClick={onOpenInvoice}>
					<HugeiconsIcon icon={ArrowUpRight01Icon} data-icon="inline-start" aria-hidden="true" />
					Open invoice
				</Button>
				{onViewQr ? (
					<Button type="button" variant="outline" onClick={onViewQr}>
						<HugeiconsIcon icon={QrCodeIcon} data-icon="inline-start" aria-hidden="true" />
						View buyer QR code
					</Button>
				) : null}
				{collections ? <InvoiceCollections key={collections.invoiceId} {...collections} /> : null}
				{vatRemittance ? <InvoiceVatRemittanceReferences {...vatRemittance} /> : null}
			</CardFooter>
		</Card>
	)
}
