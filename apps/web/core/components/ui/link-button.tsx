"use client"

import type { ComponentProps } from "react"
import type { Route } from "next"
import Link from "next/link"

import { buttonVariants, type ButtonVariants } from "@/core/components/ui/button"
import { cn } from "@/core/lib/utils"

/** A link to another page that looks like a button. */
export function LinkButton({
	className,
	variant,
	size,
	href,
	...props
}: Omit<ComponentProps<typeof Link>, "href"> & ButtonVariants & { href: string }) {
	return (
		<Link
			href={href as Route}
			className={cn(buttonVariants({ variant, size }), className)}
			{...props}
		/>
	)
}
