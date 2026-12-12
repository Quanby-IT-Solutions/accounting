import Image from "next/image"

import { BRAND_NAME, PRODUCT_VERSION_LABEL } from "@repo/contracts/product-identity"

import { cn } from "@/core/lib/utils"

const artworkSizes = {
	horizontal: { width: 226, height: 69 },
	icon: { width: 91, height: 118 },
	stacked: { width: 178, height: 139 },
} as const

export function BrandArtwork({
	variant = "horizontal",
	className,
	priority = false,
	darkSurface = false,
	decorative = false,
}: {
	variant?: keyof typeof artworkSizes
	className?: string
	priority?: boolean
	darkSurface?: boolean
	decorative?: boolean
}) {
	const sizes = artworkSizes[variant]
	return (
		<span className={cn("inline-block max-w-full", className)}>
			{!darkSurface && (
				<Image
					src={`/brand/invoices-ph-${variant}-full.svg`}
					alt={decorative ? "" : BRAND_NAME}
					{...sizes}
					loading={priority ? "eager" : "lazy"}
					className="block h-auto w-full dark:hidden"
				/>
			)}
			<Image
				src={`/brand/invoices-ph-${variant}-reversed.svg`}
				alt={decorative ? "" : BRAND_NAME}
				{...sizes}
				loading={priority ? "eager" : "lazy"}
				className={cn("h-auto w-full", darkSurface ? "block" : "hidden dark:block")}
			/>
		</span>
	)
}

interface QAccountingBrandProps {
	compact?: boolean
	collapseWithSidebar?: boolean
	showVersion?: boolean
	className?: string
	priority?: boolean
}

export function QAccountingBrand({
	compact = false,
	collapseWithSidebar = false,
	showVersion = true,
	className,
	priority = false,
}: QAccountingBrandProps) {
	return (
		<span data-slot="qaccounting-brand" className={cn("inline-flex min-w-0 text-left", className)}>
			{(compact || collapseWithSidebar) && (
				<BrandArtwork
					variant="icon"
					priority={priority}
					className={cn("w-6 shrink-0", !compact && "hidden group-data-[collapsible=icon]:block")}
				/>
			)}
			{!compact && (
				<span
					data-slot="brand-copy"
					className={cn(
						"flex min-w-0 flex-col items-start px-1.5",
						collapseWithSidebar && "group-data-[collapsible=icon]:hidden"
					)}
				>
					<BrandArtwork className="w-40" priority={priority} />
					<span
						data-slot="brand-tagline"
						className="text-muted-foreground px-1.5 text-[11px] leading-snug font-normal tracking-normal"
					>
						{showVersion && <>{PRODUCT_VERSION_LABEL} · </>}powered by Quanby Solutions Inc
					</span>
				</span>
			)}
		</span>
	)
}
