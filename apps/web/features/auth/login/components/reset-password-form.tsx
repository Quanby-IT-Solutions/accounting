"use client"

import { useMemo, useState, type FormEvent } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { toast } from "sonner"

import { Button } from "@/core/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/core/components/ui/card"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { PasswordStrength, isPasswordValid } from "@/core/components/ui/password-strength"
import { PasswordInput } from "@/features/auth/components/password-input"

import { useCompleteForgotPasswordMutation } from "../api/login.hooks"

function getErrorMessage(error: unknown): string {
	if (error instanceof Error && error.message.trim()) return error.message
	if (typeof error !== "object" || error === null) return "Failed to reset password"

	const errorRecord = error as Record<string, unknown>
	const directMessage = errorRecord["message"]
	if (typeof directMessage === "string" && directMessage.trim()) return directMessage

	const data = errorRecord["data"]
	if (typeof data === "object" && data !== null) {
		const dataMessage = (data as Record<string, unknown>)["message"]
		if (typeof dataMessage === "string" && dataMessage.trim()) return dataMessage
	}

	return "Failed to reset password"
}

export function ResetPasswordForm() {
	const router = useRouter()
	const searchParams = useSearchParams()
	const completeForgotPassword = useCompleteForgotPasswordMutation()

	const [newPassword, setNewPassword] = useState("")
	const [confirmPassword, setConfirmPassword] = useState("")

	const email = searchParams.get("email")?.trim() ?? ""
	const token = searchParams.get("token")?.trim() ?? ""
	const hasRequiredParams = email.length > 0 && token.length > 0

	const passwordsMatch = useMemo(
		() => confirmPassword.length === 0 || newPassword === confirmPassword,
		[newPassword, confirmPassword]
	)

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault()

		if (!hasRequiredParams) {
			toast.error("Invalid password reset link")
			return
		}

		if (!isPasswordValid(newPassword)) {
			toast.error("Password does not meet the requirements")
			return
		}

		if (newPassword !== confirmPassword) {
			toast.error("Passwords do not match")
			return
		}

		try {
			await completeForgotPassword.mutateAsync({
				email,
				token,
				newPassword,
			})
			toast.success("Password updated successfully. Please sign in.")
			router.push("/login")
		} catch (error) {
			toast.error(getErrorMessage(error))
		}
	}

	return (
		<Card className="w-full max-w-md border-border/70 bg-card/80 shadow-2xl backdrop-blur-2xl">
			<CardHeader>
				<CardTitle>Reset Password</CardTitle>
				<CardDescription>
					Create a new password for your account.
				</CardDescription>
			</CardHeader>
			<CardContent>
				{!hasRequiredParams ? (
					<div className="space-y-4">
						<p className="text-sm text-destructive">This reset link is invalid or incomplete.</p>
						<Link href="/login">
							<Button variant="outline">Back to Login</Button>
						</Link>
					</div>
				) : (
					<form className="space-y-4" onSubmit={handleSubmit}>
						<div className="grid gap-2">
							<Label htmlFor="reset-email">Email</Label>
							<Input id="reset-email" value={email} disabled />
						</div>

						<div className="grid gap-2">
							<Label htmlFor="new-password">New Password</Label>
							<PasswordInput
								id="new-password"
								value={newPassword}
								onChange={event => setNewPassword(event.target.value)}
								autoComplete="new-password"
								disabled={completeForgotPassword.isPending}
							/>
						</div>

						<div className="grid gap-2">
							<Label htmlFor="confirm-password">Confirm Password</Label>
							<PasswordInput
								id="confirm-password"
								value={confirmPassword}
								onChange={event => setConfirmPassword(event.target.value)}
								autoComplete="new-password"
								disabled={completeForgotPassword.isPending}
							/>
							{confirmPassword.length > 0 && !passwordsMatch && (
								<p className="text-xs text-destructive">Passwords do not match</p>
							)}
						</div>

						{newPassword.length > 0 && (
							<div className="rounded-md border border-border bg-muted/30 p-3">
								<PasswordStrength password={newPassword} />
							</div>
						)}

						<div className="flex items-center gap-2">
							<Button type="submit" disabled={completeForgotPassword.isPending}>
								{completeForgotPassword.isPending ? "Updating..." : "Update Password"}
							</Button>
							<Link href="/login">
								<Button variant="outline" type="button">
									Cancel
								</Button>
							</Link>
						</div>
					</form>
				)}
			</CardContent>
		</Card>
	)
}
