"use client"

import { Moon02Icon, Sun03Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useTheme } from "next-themes"

import { Button } from "@/core/components/ui/button"

/** The light and dark switch in the page header. CSS picks the icon, so it is right on first paint. */
export function ThemeToggle() {
	const { resolvedTheme, setTheme } = useTheme()

	return (
		<Button
			type="button"
			variant="outline"
			size="icon"
			className="text-muted-foreground size-[2.125rem] shrink-0 rounded-(--radius-control) bg-(--workspace-control) shadow-none hover:bg-(--workspace-muted)"
			aria-label="Switch between light and dark mode"
			title="Switch between light and dark mode"
			onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
		>
			<HugeiconsIcon
				icon={Moon02Icon}
				strokeWidth={1.8}
				aria-hidden="true"
				className="size-4 dark:hidden"
			/>
			<HugeiconsIcon
				icon={Sun03Icon}
				strokeWidth={1.8}
				aria-hidden="true"
				className="hidden size-4 dark:block"
			/>
		</Button>
	)
}
