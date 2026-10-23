"use client"

import * as React from "react"
import { ViewIcon, ViewOffIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { cn } from "@/core/lib/utils"

interface PasswordInputProps extends React.ComponentProps<typeof Input> {}

export function PasswordInput({ className, ...props }: PasswordInputProps) {
	const [showPassword, setShowPassword] = React.useState(false)

	return (
		<div className="relative">
			<Input
				{...props}
				type={showPassword ? "text" : "password"}
				className={cn("pr-9", className)}
			/>
			<Button
				type="button"
				variant="ghost"
				onClick={() => setShowPassword(!showPassword)}
				disabled={props.disabled}
				aria-label={showPassword ? "Hide password" : "Show password"}
				aria-controls={props.id}
				aria-pressed={showPassword}
				className="absolute top-1/2 right-1 size-7 -translate-y-1/2 p-0 hover:bg-transparent!"
			>
				<HugeiconsIcon icon={showPassword ? ViewOffIcon : ViewIcon} strokeWidth={2} />
			</Button>
		</div>
	)
}
