"use client"

import { useMemo } from "react"
import { Cancel, Check } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { getPasswordChecks } from "@repo/contracts/password-policy"

export { isPasswordValid } from "@repo/contracts/password-policy"

interface PasswordStrengthProps {
	password: string
}

export function PasswordStrength({ password }: PasswordStrengthProps) {
	const checks = useMemo(() => getPasswordChecks(password), [password])

	const strength = useMemo(() => {
		const score = Object.values(checks).filter(Boolean).length
		if (score === 0) return { label: "", color: "" }
		if (score <= 2) return { label: "Weak", color: "text-red-500 dark:text-red-400" }
		if (score <= 3) return { label: "Fair", color: "text-orange-500 dark:text-orange-400" }
		if (score < Object.keys(checks).length)
			return { label: "Good", color: "text-yellow-500 dark:text-yellow-400" }
		return { label: "Strong", color: "text-green-500 dark:text-green-400" }
	}, [checks])

	if (!password) return null

	return (
		<div className="space-y-2">
			<div className="flex items-center gap-2">
				<div className="text-sm font-medium">Password Strength:</div>
				<div className={`text-sm font-semibold ${strength.color}`}>{strength.label}</div>
			</div>
			<div className="space-y-1">
				<PasswordCheck label="At least 12 characters" passed={checks.minLength} />
				<PasswordCheck label="One uppercase letter" passed={checks.hasUpperCase} />
				<PasswordCheck label="One lowercase letter" passed={checks.hasLowerCase} />
				<PasswordCheck label="One number" passed={checks.hasNumber} />
				<PasswordCheck label="One special character" passed={checks.hasSpecial} />
				<PasswordCheck label="At most 128 characters" passed={checks.maxLength} />
				<PasswordCheck label="Avoid common passwords" passed={checks.notCommon} />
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
