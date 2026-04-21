"use client"

import type { ReactNode } from "react"

type AssetModalProps = {
	open: boolean
	title: string
	description?: string
	onClose: () => void
	children: ReactNode
	footer?: ReactNode
}

export function AssetModal({
	open,
	title,
	description,
	onClose,
	children,
	footer,
}: AssetModalProps) {
	if (!open) return null

	return (
		<div className="fixed inset-0 z-50 bg-black/45 p-4">
			<div className="mx-auto flex h-full w-full max-w-3xl items-center justify-center">
				<div className="border-border bg-background max-h-[90vh] w-full overflow-hidden rounded-2xl border shadow-2xl">
					<div className="border-border flex items-start justify-between gap-4 border-b px-6 py-4">
						<div>
							<h2 className="text-foreground text-lg font-semibold">{title}</h2>
							{description ? (
								<p className="text-muted-foreground mt-1 text-sm">{description}</p>
							) : null}
						</div>
						<button
							type="button"
							onClick={onClose}
							className="border-border text-muted-foreground hover:bg-muted hover:text-foreground rounded-md border px-3 py-1.5 text-sm transition"
						>
							Close
						</button>
					</div>
					<div className="max-h-[calc(90vh-8.5rem)] overflow-y-auto px-6 py-5">{children}</div>
					{footer ? <div className="border-border border-t px-6 py-4">{footer}</div> : null}
				</div>
			</div>
		</div>
	)
}
