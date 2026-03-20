"use client"

import Barcode from "react-barcode"

import { cn } from "@/core/lib/utils"

type CentralizedBarcodeProps = {
	value: string
	className?: string
	height?: number
	width?: number
	fontSize?: number
	displayValue?: boolean
}

function sanitizeBarcodeValue(value: string) {
	return value
		.normalize("NFKD")
		.replace(/[^\x20-\x7E]/g, "")
		.trim()
}

export function CentralizedBarcode({
	value,
	className,
	height = 30,
	width = 1,
	fontSize = 10,
	displayValue = false,
}: CentralizedBarcodeProps) {
	const safeValue = sanitizeBarcodeValue(value)

	if (!safeValue) {
		return (
			<div
				className={cn(
					"rounded border border-dashed bg-slate-50 px-2 py-1 text-center text-xs text-muted-foreground",
					className
				)}
			>
				No barcode value
			</div>
		)
	}

	return (
		<div className={cn("overflow-hidden rounded border bg-white p-1", className)}>
			<Barcode
				value={safeValue}
				format="CODE128"
				height={height}
				width={width}
				fontSize={fontSize}
				margin={0}
				displayValue={displayValue}
				background="#ffffff"
				lineColor="#111827"
				renderer="svg"
			/>
		</div>
	)
}
