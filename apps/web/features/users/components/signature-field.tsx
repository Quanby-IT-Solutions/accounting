"use client"

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type PointerEvent } from "react"

import { Button } from "@/core/components/ui/button"
import { Label } from "@/core/components/ui/label"

interface SignatureFieldProps {
	label?: string
	value?: string | null
	file: File | null
	onFileChange: (file: File | null) => void
	onRemove: () => void
	disabled?: boolean
}

async function removeLightBackground(file: File): Promise<File> {
	const imageBitmap = await createImageBitmap(file)
	const canvas = document.createElement("canvas")
	canvas.width = imageBitmap.width
	canvas.height = imageBitmap.height
	const context = canvas.getContext("2d")
	if (!context) return file

	context.drawImage(imageBitmap, 0, 0)
	const imageData = context.getImageData(0, 0, canvas.width, canvas.height)
	const data = imageData.data

	for (let index = 0; index < data.length; index += 4) {
		const red = data[index] ?? 0
		const green = data[index + 1] ?? 0
		const blue = data[index + 2] ?? 0
		const alpha = data[index + 3] ?? 0
		const isNearWhite = red > 240 && green > 240 && blue > 240

		if (isNearWhite) {
			data[index + 3] = 0
		} else if (alpha > 0) {
			// Normalize visible strokes to black for cleaner signatures.
			data[index] = 0
			data[index + 1] = 0
			data[index + 2] = 0
		}
	}

	context.putImageData(imageData, 0, 0)

	const blob = await new Promise<Blob | null>(resolve => {
		canvas.toBlob(resolve, "image/png")
	})
	if (!blob) return file

	return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}-signature.png`, {
		type: "image/png",
	})
}

export function SignatureField({
	label = "E-signature",
	value,
	file,
	onFileChange,
	onRemove,
	disabled = false,
}: SignatureFieldProps) {
	const fileInputRef = useRef<HTMLInputElement | null>(null)
	const canvasRef = useRef<HTMLCanvasElement | null>(null)
	const isDrawingRef = useRef(false)
	const [hasDrawing, setHasDrawing] = useState(false)
	const [isProcessing, setIsProcessing] = useState(false)

	const previewUrl = useMemo(() => {
		if (file) return URL.createObjectURL(file)
		return value ?? null
	}, [file, value])

	useEffect(() => {
		return () => {
			if (file && previewUrl?.startsWith("blob:")) {
				URL.revokeObjectURL(previewUrl)
			}
		}
	}, [file, previewUrl])

	useEffect(() => {
		const canvas = canvasRef.current
		if (!canvas) return
		const context = canvas.getContext("2d")
		if (!context) return

		context.clearRect(0, 0, canvas.width, canvas.height)
		context.lineCap = "round"
		context.lineJoin = "round"
		context.strokeStyle = "#000000"
		context.lineWidth = 2.2
	}, [])

	const drawAt = (clientX: number, clientY: number) => {
		const canvas = canvasRef.current
		if (!canvas || !isDrawingRef.current) return

		const context = canvas.getContext("2d")
		if (!context) return

		const rect = canvas.getBoundingClientRect()
		const x = ((clientX - rect.left) / rect.width) * canvas.width
		const y = ((clientY - rect.top) / rect.height) * canvas.height

		context.lineTo(x, y)
		context.stroke()
		context.beginPath()
		context.moveTo(x, y)
	}

	const exportCanvasToFile = async () => {
		const canvas = canvasRef.current
		if (!canvas || disabled) return

		const blob = await new Promise<Blob | null>(resolve => {
			canvas.toBlob(resolve, "image/png")
		})
		if (!blob) return

		onFileChange(new File([blob], `signature-${Date.now()}.png`, { type: "image/png" }))
	}

	const handlePointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
		if (disabled) return
		const canvas = canvasRef.current
		if (!canvas) return
		const context = canvas.getContext("2d")
		if (!context) return

		const rect = canvas.getBoundingClientRect()
		const x = ((event.clientX - rect.left) / rect.width) * canvas.width
		const y = ((event.clientY - rect.top) / rect.height) * canvas.height

		isDrawingRef.current = true
		canvas.setPointerCapture(event.pointerId)
		context.beginPath()
		context.moveTo(x, y)
	}

	const handlePointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
		drawAt(event.clientX, event.clientY)
	}

	const finishDrawing = (event: PointerEvent<HTMLCanvasElement>) => {
		const canvas = canvasRef.current
		if (canvas?.hasPointerCapture(event.pointerId)) {
			canvas.releasePointerCapture(event.pointerId)
		}
		if (isDrawingRef.current) {
			setHasDrawing(true)
			void exportCanvasToFile()
		}
		isDrawingRef.current = false
	}

	const clearCanvas = () => {
		const canvas = canvasRef.current
		if (!canvas) return
		const context = canvas.getContext("2d")
		if (!context) return
		context.clearRect(0, 0, canvas.width, canvas.height)
		setHasDrawing(false)
	}

	const handleUploadFile = async (event: ChangeEvent<HTMLInputElement>) => {
		const selectedFile = event.target.files?.[0]
		if (!selectedFile) return

		setIsProcessing(true)
		try {
			const cleaned = await removeLightBackground(selectedFile)
			onFileChange(cleaned)
		} finally {
			setIsProcessing(false)
			event.target.value = ""
		}
	}

	return (
		<div className="space-y-4">
			<div className="space-y-1">
				<Label>{label}</Label>
				<p className="text-muted-foreground text-xs">
					Draw your signature or upload one. Uploaded files are cleaned with automatic light
					background removal.
				</p>
			</div>

			<div className="border-border/80 from-muted/30 to-muted/10 rounded-2xl border bg-gradient-to-b p-4 shadow-sm">
				<canvas
					ref={canvasRef}
					width={900}
					height={220}
					onPointerDown={handlePointerDown}
					onPointerMove={handlePointerMove}
					onPointerUp={finishDrawing}
					onPointerLeave={finishDrawing}
					className="border-border/90 bg-background h-44 w-full touch-none rounded-xl border border-dashed"
				/>
				<div className="mt-4 flex flex-wrap items-center gap-2">
					<Button type="button" variant="outline" onClick={clearCanvas} disabled={disabled}>
						Clear Canvas
					</Button>
					{hasDrawing && (
						<span className="text-muted-foreground self-center text-xs">Drawing ready to save</span>
					)}
					<input
						ref={fileInputRef}
						type="file"
						accept="image/png,image/jpeg,image/webp"
						className="hidden"
						onChange={handleUploadFile}
						disabled={disabled}
					/>
					<Button
						type="button"
						variant="outline"
						onClick={() => fileInputRef.current?.click()}
						disabled={disabled || isProcessing}
					>
						{isProcessing ? "Cleaning..." : "Upload Signature"}
					</Button>
					<Button type="button" variant="ghost" onClick={onRemove} disabled={disabled}>
						Remove Signature
					</Button>
				</div>
			</div>

			{previewUrl && (
				<div className="border-border bg-card rounded-xl border p-3">
					<p className="text-muted-foreground mb-2 text-xs">Preview</p>
					<img
						src={previewUrl}
						alt="Signature preview"
						className="border-border bg-background max-h-28 w-auto rounded-md border p-2"
					/>
				</div>
			)}
		</div>
	)
}
