import Image from "next/image"

import {
	PRODUCT_IDENTITY,
	PRODUCT_NAME,
	PRODUCT_VERSION_LABEL,
} from "@repo/contracts/product-identity"

import { cn } from "@/core/lib/utils"

interface QAccountingBrandProps {
	compact?: boolean
	className?: string
	priority?: boolean
}

export function QAccountingBrand({
	compact = false,
	className,
	priority = false,
}: QAccountingBrandProps) {
	return (
		<span
			data-slot="qaccounting-brand"
			className={cn("inline-flex min-w-0 items-center gap-3 text-left", className)}
		>
			<span
				data-slot="brand-logo"
				className="inline-flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#244a7d]/10 bg-white p-1.5"
			>
				<Image
					src="/quanby-e-invoicing-mark.svg"
					alt={compact ? PRODUCT_IDENTITY : ""}
					width={48}
					height={48}
					className="size-full object-contain"
					priority={priority}
				/>
			</span>
			{!compact ? (
				<span data-slot="brand-copy" className="flex min-w-0 flex-col gap-1">
					<strong
						data-slot="brand-name"
						className="text-lg leading-tight font-semibold tracking-[-0.035em] whitespace-normal"
					>
						{PRODUCT_NAME}
					</strong>
					<span
						data-slot="brand-tagline"
						className="text-muted-foreground text-[10px] leading-snug font-normal tracking-normal"
					>
						{PRODUCT_VERSION_LABEL} · powered by Quanby Solutions Inc
					</span>
				</span>
			) : null}
		</span>
	)
}
