import Link from "next/link"

import { cn } from "@/core/lib/utils"

const pages = [
	{ page: "login", label: "Sign in", href: "/login" },
	{ page: "register", label: "Sign up", href: "/register" },
] as const

export function AuthPageNavigation({
	active,
	className,
}: {
	active: "login" | "register"
	className?: string
}) {
	return (
		<nav
			aria-label="Account access"
			className={cn(
				"mb-7 grid grid-cols-2 border-b border-[var(--auth-tab-border)] text-sm font-medium",
				className
			)}
		>
			{pages.map(item => (
				<Link
					key={item.page}
					href={item.href}
					aria-current={active === item.page ? "page" : undefined}
					className={cn(
						"px-4 py-3 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--auth-focus)]",
						active === item.page
							? "relative text-[var(--auth-foreground)] after:absolute after:right-0 after:-bottom-px after:left-0 after:h-0.5 after:bg-[var(--auth-title-accent)]"
							: "text-[var(--auth-soft)] hover:text-[var(--auth-foreground)]"
					)}
				>
					{item.label}
				</Link>
			))}
		</nav>
	)
}
