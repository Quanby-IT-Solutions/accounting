"use client"

import { useState, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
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
import { authClient } from "@/services/better-auth/auth-client"
import { PasswordPageSkeleton } from "@/features/auth/components/auth-page-skeleton"
import { PasswordInput } from "@/features/auth/components/password-input"
import {
	clearOfflineDataAfterSignOut,
	confirmOfflineSignOut,
} from "@/features/offline/components/offline-provider"
import { useResetPasswordMutation, useUserQuery } from "@/features/users/api/users.hooks"

import styles from "./force-password-change-form.module.css"

export function ForcePasswordChangeForm({ redirectTo = "/dashboard" }: { redirectTo?: string }) {
	const router = useRouter()
	const queryClient = useQueryClient()
	const { data: session } = authClient.useSession()
	const userId = session?.user?.id ?? ""
	const { data: user, isLoading } = useUserQuery(userId)
	const resetPasswordMutation = useResetPasswordMutation()

	const [currentPassword, setCurrentPassword] = useState("")
	const [newPassword, setNewPassword] = useState("")
	const [confirmPassword, setConfirmPassword] = useState("")

	const reasonLabel = "Update your password to secure your account and continue."

	async function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		if (resetPasswordMutation.isPending) return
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
			// A full page load follows the workspace's redirect to setup; an in-app one stays blank.
			window.location.assign(redirectTo)
		} catch (error: any) {
			toast.error(error?.message || "Failed to update password")
		}
	}

	async function handleSignOut() {
		try {
			if (!(await confirmOfflineSignOut())) return
			const result = await authClient.signOut()
			if (result.error) throw new Error(result.error.message || "Failed to sign out")
			try {
				await clearOfflineDataAfterSignOut()
			} catch {
				toast.error(
					"Signed out, but saved offline data could not be cleared. Clear this site's browser data on shared devices."
				)
			} finally {
				queryClient.clear()
			}
			router.push("/login")
			router.refresh()
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to sign out")
		}
	}

	if (isLoading)
		return (
			<main className={styles.page}>
				<PasswordPageSkeleton forced />
			</main>
		)

	return (
		<main className={styles.page}>
			<Card className={styles.card}>
				<CardHeader className={styles.header}>
					<p className={styles.eyebrow}>ACCOUNT SECURITY</p>
					<CardTitle>
						<h1 className={styles.title}>Set your new password</h1>
					</CardTitle>
					<CardDescription className={styles.description}>{reasonLabel}</CardDescription>
				</CardHeader>
				<CardContent className={styles.content}>
					<form
						className={styles.form}
						onSubmit={handleSubmit}
						aria-busy={resetPasswordMutation.isPending}
					>
						<div className={styles.field}>
							<Label htmlFor="current-password">Current Password</Label>
							<PasswordInput
								id="current-password"
								value={currentPassword}
								onChange={event => setCurrentPassword(event.target.value)}
								autoComplete="current-password"
								required
								aria-describedby="current-password-help"
								disabled={isLoading || resetPasswordMutation.isPending}
							/>
							<p id="current-password-help" className={styles.hint}>
								Enter your current or temporary password.
							</p>
						</div>

						<div className={styles.field}>
							<Label htmlFor="new-password">New Password</Label>
							<PasswordInput
								id="new-password"
								aria-describedby="new-password-help"
								value={newPassword}
								onChange={event => setNewPassword(event.target.value)}
								autoComplete="new-password"
								required
								maxLength={128}
								disabled={isLoading || resetPasswordMutation.isPending}
							/>
							<p id="new-password-help" className={styles.hint}>
								12–128 characters, uppercase, lowercase, number, and symbol.
							</p>
						</div>

						<div className={styles.field}>
							<Label htmlFor="confirm-password">Confirm New Password</Label>
							<PasswordInput
								id="confirm-password"
								aria-invalid={confirmPassword.length > 0 && confirmPassword !== newPassword}
								aria-describedby={
									confirmPassword.length > 0 && confirmPassword !== newPassword
										? "password-mismatch"
										: undefined
								}
								value={confirmPassword}
								onChange={event => setConfirmPassword(event.target.value)}
								autoComplete="new-password"
								required
								maxLength={128}
								disabled={isLoading || resetPasswordMutation.isPending}
							/>
							{confirmPassword.length > 0 && confirmPassword !== newPassword ? (
								<p id="password-mismatch" className={styles.error} role="status">
									Passwords do not match.
								</p>
							) : null}
						</div>

						{newPassword ? (
							<div className={styles.strength}>
								<PasswordStrength password={newPassword} />
							</div>
						) : null}

						<div className={styles.actions}>
							<Button type="submit" disabled={isLoading || resetPasswordMutation.isPending}>
								{resetPasswordMutation.isPending ? "Updating..." : "Update password & continue"}
							</Button>
							<Button
								type="button"
								variant="outline"
								onClick={() => void handleSignOut()}
								disabled={resetPasswordMutation.isPending}
							>
								Sign Out
							</Button>
						</div>
					</form>
				</CardContent>
			</Card>
		</main>
	)
}
