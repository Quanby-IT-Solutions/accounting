"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import { Button } from "@/core/components/ui/button"
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/core/components/ui/card"
import { Label } from "@/core/components/ui/label"
import { isPasswordValid, PasswordStrength } from "@/core/components/ui/password-strength"
import { isPasswordExpired } from "@/core/lib/security-policy"
import { authClient } from "@/services/better-auth/auth-client"
import { PasswordInput } from "@/features/auth/components/password-input"
import { useResetPasswordMutation, useUserQuery } from "@/features/users/api/users.hooks"

export function ForcePasswordChangeForm() {
	const router = useRouter()
	const { data: session } = authClient.useSession()
	const userId = session?.user?.id ?? ""
	const { data: user, isLoading } = useUserQuery(userId)
	const resetPasswordMutation = useResetPasswordMutation()

	const [currentPassword, setCurrentPassword] = useState("")
	const [newPassword, setNewPassword] = useState("")
	const [confirmPassword, setConfirmPassword] = useState("")

	const passwordExpired = isPasswordExpired(user?.passwordExpiresAt)
	const mustChangePassword = Boolean(user?.mustChangePassword)
	const reasonLabel = mustChangePassword
		? "You need to change your password before you can continue."
		: passwordExpired
			? "Your password has expired after 60 days and must be updated."
			: "Update your password to continue."

	async function handleSubmit() {
		if (!user) return
		if (!currentPassword.trim()) {
			toast.error("Current password is required")
			return
		}
		if (newPassword !== confirmPassword) {
			toast.error("Passwords do not match")
			return
		}
		if (!isPasswordValid(newPassword)) {
			toast.error("Password does not meet the requirements")
			return
		}

		try {
			await resetPasswordMutation.mutateAsync({
				id: user.id,
				currentPassword,
				newPassword,
				initiatedBy: user.name || "Account Owner",
				clearMustChangePassword: true,
				reason: "forced-password-change",
			})
			toast.success("Password updated successfully")
			setCurrentPassword("")
			setNewPassword("")
			setConfirmPassword("")
			router.push("/accounting/company-profile")
			router.refresh()
		} catch (error: any) {
			toast.error(error?.message || "Failed to update password")
		}
	}

	async function handleSignOut() {
		await authClient.signOut()
		router.push("/login")
		router.refresh()
	}

	return (
		<Card className="border-border/70 bg-card/85 w-full max-w-lg shadow-2xl backdrop-blur-2xl">
			<CardHeader>
				<CardTitle>Password Update Required</CardTitle>
				<CardDescription>{reasonLabel}</CardDescription>
			</CardHeader>
			<CardContent className="space-y-4">
				<div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
					For security, your account is limited until this password update is completed.
				</div>

				<div className="grid gap-2">
					<Label htmlFor="current-password">Current Password</Label>
					<PasswordInput
						id="current-password"
						value={currentPassword}
						onChange={event => setCurrentPassword(event.target.value)}
						autoComplete="current-password"
						disabled={isLoading || resetPasswordMutation.isPending}
					/>
				</div>

				<div className="grid gap-2">
					<Label htmlFor="new-password">New Password</Label>
					<PasswordInput
						id="new-password"
						value={newPassword}
						onChange={event => setNewPassword(event.target.value)}
						autoComplete="new-password"
						disabled={isLoading || resetPasswordMutation.isPending}
					/>
				</div>

				<div className="grid gap-2">
					<Label htmlFor="confirm-password">Confirm New Password</Label>
					<PasswordInput
						id="confirm-password"
						value={confirmPassword}
						onChange={event => setConfirmPassword(event.target.value)}
						autoComplete="new-password"
						disabled={isLoading || resetPasswordMutation.isPending}
					/>
				</div>

				{newPassword ? (
					<div className="border-border bg-muted/30 rounded-md border p-3">
						<PasswordStrength password={newPassword} />
					</div>
				) : null}

				<div className="flex flex-wrap gap-2">
					<Button
						onClick={() => void handleSubmit()}
						disabled={isLoading || resetPasswordMutation.isPending}
					>
						{resetPasswordMutation.isPending ? "Updating..." : "Update Password"}
					</Button>
					<Button
						variant="outline"
						onClick={() => void handleSignOut()}
						disabled={resetPasswordMutation.isPending}
					>
						Sign Out
					</Button>
				</div>
			</CardContent>
		</Card>
	)
}
