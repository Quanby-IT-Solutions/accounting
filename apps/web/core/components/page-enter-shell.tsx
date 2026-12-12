import type { ReactNode } from "react"

interface PageEnterShellProps {
	children: ReactNode
	className?: string
}

export function PageEnterShell({ children, className }: PageEnterShellProps) {
	return (
		<div data-page-enter="" className={className}>
			<div data-page-enter-shell="" className={className}>
				{children}
			</div>
		</div>
	)
}
