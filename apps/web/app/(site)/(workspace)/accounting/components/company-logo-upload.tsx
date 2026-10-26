"use client"

import { useState } from "react"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { uploadCompanyLogo } from "@/features/company-profile/api/upload-company-logo"

export function CompanyLogoUpload({
	id,
	value,
	name,
	disabled,
	onChange,
	onBusyChange,
}: {
	id: string
	value: string
	name: string
	disabled?: boolean
	onChange: (url: string) => void
	onBusyChange: (busy: boolean) => void
}) {
	const [busy, setBusy] = useState(false)
	const [error, setError] = useState<string | null>(null)
	async function upload(file?: File) {
		if (!file) return
		setError(null)
		if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
			setError("Choose a PNG, JPG, or WebP image.")
			return
		}
		if (file.size > 5 * 1024 * 1024) {
			setError("Choose an image smaller than 5 MB.")
			return
		}
		setBusy(true)
		onBusyChange(true)
		try {
			onChange(await uploadCompanyLogo(file))
		} catch (err) {
			setError(err instanceof Error ? err.message : "Logo upload failed. Please try again.")
		} finally {
			setBusy(false)
			onBusyChange(false)
		}
	}
	return (
		<div className="dark:border-border mt-2 space-y-3 rounded-2xl border border-dashed border-slate-300 p-4">
			{value ? (
				<div className="flex items-center gap-4">
					{/* eslint-disable-next-line @next/next/no-img-element */}
					<img
						src={value}
						alt={`${name || "Company"} logo`}
						className="h-20 w-20 rounded-lg border bg-white object-contain p-2"
					/>
					<Button
						type="button"
						variant="outline"
						disabled={busy || disabled}
						onClick={() => {
							onChange("")
							setError(null)
						}}
					>
						Remove logo
					</Button>
				</div>
			) : null}
			<Input
				id={id}
				type="file"
				accept="image/png,image/jpeg,image/webp"
				disabled={busy || disabled}
				aria-describedby={`${id}-help`}
				className="text-foreground file:text-foreground dark:text-slate-100 dark:file:text-slate-100"
				onChange={event => {
					void upload(event.target.files?.[0])
					event.target.value = ""
				}}
			/>
			<p id={`${id}-help`} className="text-muted-foreground text-xs">
				{busy
					? "Uploading logo…"
					: "PNG, JPG, or WebP, up to 5 MB. Your logo appears on your company profile and invoices."}
			</p>
			{error ? (
				<p role="alert" className="text-destructive text-sm">
					{error}
				</p>
			) : null}
		</div>
	)
}
