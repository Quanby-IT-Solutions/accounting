import type { ReactNode } from "react"

import { cn } from "@/core/lib/utils"

type PageEnterMode = "shell-only" | "stagger"

interface PageEnterShellProps {
	children: ReactNode
	mode: PageEnterMode
	className?: string
	shellClassName?: string
}

export function PageEnterShell({ children, mode, className, shellClassName }: PageEnterShellProps) {
	return (
		<div data-page-enter="" data-page-enter-mode={mode} className={cn(className)}>
			<div data-page-enter-shell="" className={cn(className, shellClassName)}>
				{children}
			</div>
		</div>
	)
}
