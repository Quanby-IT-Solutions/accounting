"use client"

import { useEffect, useRef, useState } from "react"
import type { ChangeEvent, DragEvent } from "react"

import { Avatar, AvatarFallback, AvatarImage } from "@/core/components/ui/avatar"
import { Button } from "@/core/components/ui/button"
import { Label } from "@/core/components/ui/label"

interface AvatarUploadFieldProps {
	label?: string
	value?: string | null // Existing avatar URL
	file?: File | null // Local file, not uploaded yet
	disabled?: boolean
	onFileChange: (file: File | null) => void
	onRemove: () => void
}

function getInitialsFromUrl(url?: string | null): string {
	if (!url) return "AV"
	return "AV"
}

export function AvatarUploadField({
	label = "Avatar",
	value,
	file,
	disabled,
	onFileChange,
	onRemove,
}: AvatarUploadFieldProps) {
	const inputRef = useRef<HTMLInputElement | null>(null)
	const [error, setError] = useState<string | null>(null)
	const [isDragOver, setIsDragOver] = useState(false)
	const [previewUrl, setPreviewUrl] = useState<string | null>(value ?? null)

	useEffect(() => {
		if (!file) {
			setPreviewUrl(value ?? null)
			return
		}

		const objectUrl = URL.createObjectURL(file)
		setPreviewUrl(objectUrl)

		return () => {
			URL.revokeObjectURL(objectUrl)
		}
	}, [file, value])

	const handlePick = () => {
		inputRef.current?.click()
	}

	const validateAndSetFile = (nextFile: File) => {
		setError(null)

		if (!nextFile.type.startsWith("image/")) {
			setError("Please select an image file")
			return
		}

		const maxSize = 5 * 1024 * 1024
		if (nextFile.size > maxSize) {
			setError("Image must be smaller than 5MB")
			return
		}

		onFileChange(nextFile)
	}

	const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
		const file = event.target.files?.[0]
		if (!file) return
		validateAndSetFile(file)
		event.target.value = ""
	}

	const handleDrop = (event: DragEvent<HTMLDivElement>) => {
		event.preventDefault()
		if (disabled) return

		setIsDragOver(false)
		const file = event.dataTransfer.files?.[0]
		if (!file) return
		validateAndSetFile(file)
	}

	return (
		<div className="grid gap-2">
			<Label>{label}</Label>
				<div className="rounded-lg border border-border bg-card p-3">
					<div className="flex items-center gap-3">
						<Avatar className="size-16">
							<AvatarImage src={previewUrl ?? undefined} alt="Avatar" />
							<AvatarFallback>{getInitialsFromUrl(previewUrl)}</AvatarFallback>
						</Avatar>

						<div className="min-w-0 flex-1 space-y-1">
							<p className="text-sm font-medium">Profile photo</p>
							<p className="text-xs text-muted-foreground">
								PNG/JPG, up to 5MB. Recommended square image.
							</p>
							{file?.name && (
								<p className="truncate text-xs text-muted-foreground italic">
									Ready to upload: {file.name}
								</p>
							)}
						</div>
					</div>

				<div
					onClick={handlePick}
						onDragEnter={e => {
							e.preventDefault()
							if (!disabled) setIsDragOver(true)
						}}
						onDragOver={e => {
							e.preventDefault()
							if (!disabled) setIsDragOver(true)
						}}
					onDragLeave={e => {
						e.preventDefault()
						setIsDragOver(false)
					}}
					onDrop={handleDrop}
						className={`mt-3 rounded-md border-2 border-dashed p-6 text-center transition-colors ${
							isDragOver
								? "border-primary bg-primary/5"
								: "border-border bg-background"
						} ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
						>
							<p className="text-sm font-medium">Drag and drop image here</p>
						<p className="mt-1 text-xs text-muted-foreground">
							or click to select a file (PNG, JPG, WEBP)
						</p>
						<div className="mt-3 flex justify-center">
							<Button
								type="button"
								variant="outline"
								onClick={e => {
									e.stopPropagation()
									handlePick()
								}}
								disabled={disabled}
							>
								Select File
							</Button>
						</div>
					</div>

					<div className="mt-3 flex flex-wrap items-center justify-center gap-2">
						{(previewUrl || file) && (
							<Button type="button" variant="ghost" onClick={onRemove} disabled={disabled}>
								Remove
							</Button>
						)}
					</div>
				</div>

			<input
				ref={inputRef}
					type="file"
					accept="image/*"
					onChange={handleFileChange}
					className="hidden"
					disabled={disabled}
				/>

			{error && <p className="text-xs text-destructive italic">{error}</p>}
		</div>
	)
}
