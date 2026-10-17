"use client"

import { useMemo } from "react"
import { Cancel, Check } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

interface PasswordStrengthProps {
	password: string
}

export function PasswordStrength({ password }: PasswordStrengthProps) {
	const checks = useMemo(() => {
		return {
			minLength: password.length >= 8,
			hasUpperCase: /[A-Z]/.test(password),
			hasLowerCase: /[a-z]/.test(password),
			hasNumber: /[0-9]/.test(password),
			hasSpecial: /[!@#$%^&*(),.?":{}|<>]/.test(password),
		}
	}, [password])

	const strength = useMemo(() => {
		const score = Object.values(checks).filter(Boolean).length
		if (score === 0) return { label: "", color: "" }
		if (score <= 2) return { label: "Weak", color: "text-red-500 dark:text-red-400" }
		if (score <= 3) return { label: "Fair", color: "text-orange-500 dark:text-orange-400" }
		if (score <= 4) return { label: "Good", color: "text-yellow-500 dark:text-yellow-400" }
		return { label: "Strong", color: "text-green-500 dark:text-green-400" }
	}, [checks])

	const allPassed = Object.values(checks).every(Boolean)

	if (!password) return null

	return (
		<div className="space-y-2">
			<div className="flex items-center gap-2">
				<div className="text-sm font-medium">Password Strength:</div>
				<div className={`text-sm font-semibold ${strength.color}`}>{strength.label}</div>
			</div>
			<div className="space-y-1">
				<PasswordCheck label="At least 8 characters" passed={checks.minLength} />
				<PasswordCheck label="One uppercase letter" passed={checks.hasUpperCase} />
				<PasswordCheck label="One lowercase letter" passed={checks.hasLowerCase} />
				<PasswordCheck label="One number" passed={checks.hasNumber} />
				<PasswordCheck label="One special character" passed={checks.hasSpecial} />
			</div>
		</div>
	)
}

function PasswordCheck({ label, passed }: { label: string; passed: boolean }) {
	return (
		<div className="flex items-center gap-2">
			<HugeiconsIcon
				icon={passed ? Check : Cancel}
				className={`h-4 w-4 ${passed ? "text-green-500 dark:text-green-400" : "text-muted-foreground"}`}
			/>
			<span
				className={`text-xs ${passed ? "text-green-700 dark:text-green-300" : "text-muted-foreground"}`}
			>
				{label}
			</span>
		</div>
	)
}

export function isPasswordValid(password: string): boolean {
	return (
		password.length >= 8 &&
		/[A-Z]/.test(password) &&
		/[a-z]/.test(password) &&
		/[0-9]/.test(password) &&
		/[!@#$%^&*(),.?":{}|<>]/.test(password)
	)
}
