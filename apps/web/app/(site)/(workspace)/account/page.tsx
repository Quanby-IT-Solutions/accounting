"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import { accountRoleLabel } from "@repo/contracts"

import { BrandArtwork } from "@/core/components/brand/qaccounting-brand"
import { WorkspacePageSkeleton } from "@/core/components/loading/workspace-page-skeleton"
import { PageHeader } from "@/core/components/page-header"
import { Avatar, AvatarFallback, AvatarImage } from "@/core/components/ui/avatar"
import { Button } from "@/core/components/ui/button"
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/core/components/ui/card"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/core/components/ui/input-otp"
import { Label } from "@/core/components/ui/label"
import { isPasswordValid, PasswordStrength } from "@/core/components/ui/password-strength"
import { getApiUrl } from "@/core/lib/utils"
import { authClient } from "@/services/better-auth/auth-client"
import { PasswordInput } from "@/features/auth/components/password-input"
import {
	useResetPasswordMutation,
	useSetUserEsignMutation,
	useUpdateUserMutation,
	useUserEsignQuery,
	useUserQuery,
} from "@/features/users/api/users.hooks"
import { AvatarUploadField } from "@/features/users/components/avatar-upload-field"
import { SignatureField } from "@/features/users/components/signature-field"

export default function AccountPage() {
	const router = useRouter()
	const { data: session } = authClient.useSession()
	const userId = session?.user?.id ?? ""
	const { data: user, isLoading } = useUserQuery(userId)
	const { data: userEsign } = useUserEsignQuery(userId)
	const updateUserMutation = useUpdateUserMutation()
	const resetPasswordMutation = useResetPasswordMutation()
	const setUserEsignMutation = useSetUserEsignMutation()

	const [avatarFile, setAvatarFile] = useState<File | null>(null)
	const [avatarCleared, setAvatarCleared] = useState(false)
	const [signatureFile, setSignatureFile] = useState<File | null>(null)
	const [signatureCleared, setSignatureCleared] = useState(false)
	const [currentPassword, setCurrentPassword] = useState("")
	const [newPassword, setNewPassword] = useState("")
	const [confirmPassword, setConfirmPassword] = useState("")
	const [enableTwoFactorModalOpen, setEnableTwoFactorModalOpen] = useState(false)
	const [disableTwoFactorModalOpen, setDisableTwoFactorModalOpen] = useState(false)
	const [enableTwoFactorCode, setEnableTwoFactorCode] = useState("")
	const [disableTwoFactorPassword, setDisableTwoFactorPassword] = useState("")
	const [isSendingTwoFactorCode, setIsSendingTwoFactorCode] = useState(false)
	const [isEnablingTwoFactor, setIsEnablingTwoFactor] = useState(false)
	const [isDisablingTwoFactor, setIsDisablingTwoFactor] = useState(false)

	const twoFactorEnabled = Boolean((session?.user as any)?.twoFactorEnabled)
	const requiresPasswordChange = Boolean(user?.mustChangePassword)

	const uploadFileByFolder = async (file: File, folder: "profile" | "signatures") => {
		const formData = new FormData()
		formData.append("file", file)

		const response = await fetch(`${getApiUrl()}/upload/single?folder=${folder}`, {
			method: "POST",
			body: formData,
			credentials: "include",
		})
		if (!response.ok) throw new Error("Failed to upload file")
		const result = (await response.json()) as { url?: string }
		if (!result.url) throw new Error("Invalid upload response")
		return result.url
	}

	const handleSaveAvatar = async () => {
		if (!user) return
		try {
			let image = avatarCleared ? null : user.image
			if (avatarFile) {
				image = await uploadFileByFolder(avatarFile, "profile")
			}
			await updateUserMutation.mutateAsync({
				id: user.id,
				image: image ?? null,
			})
			setAvatarFile(null)
			setAvatarCleared(false)
			toast.success("Avatar updated")
			router.refresh()
		} catch (error: any) {
			toast.error(error?.message || "Failed to update avatar")
		}
	}

	const handleSaveAvatarFromProfileCard = async (file: File) => {
		if (!user) return
		try {
			const image = await uploadFileByFolder(file, "profile")
			await updateUserMutation.mutateAsync({
				id: user.id,
				image,
			})
			setAvatarFile(null)
			setAvatarCleared(false)
			toast.success("Avatar updated")
			router.refresh()
		} catch (error: any) {
			toast.error(error?.message || "Failed to update avatar")
		}
	}

	const handleSaveSignature = async () => {
		if (!user) return

		try {
			let esign = signatureCleared ? null : (userEsign?.esign ?? null)

			if (signatureFile) {
				esign = await uploadFileByFolder(signatureFile, "signatures")
			}

			await setUserEsignMutation.mutateAsync({
				id: user.id,
				esign,
			})

			setSignatureFile(null)
			setSignatureCleared(false)
			toast.success("Signature updated")
			router.refresh()
		} catch (error: any) {
			toast.error(error?.message || "Failed to update signature")
		}
	}

	const handleChangePassword = async () => {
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
			toast.error("Password does not meet requirements")
			return
		}
		try {
			await resetPasswordMutation.mutateAsync({
				id: user.id,
				currentPassword,
				newPassword,
				initiatedBy: user.name || "Account Owner",
				clearMustChangePassword: true,
				reason: "account-security",
			})
			setCurrentPassword("")
			setNewPassword("")
			setConfirmPassword("")
			toast.success("Password changed successfully")
		} catch (error: any) {
			toast.error(error?.message || "Failed to change password")
		}
	}

	const sendEnableTwoFactorCode = async () => {
		setIsSendingTwoFactorCode(true)
		try {
			const result = await authClient.twoFactor.sendOtp({
				fetchOptions: {
					body: {
						trustDevice: true,
						purpose: "enable",
					},
				},
			})
			if (result.error) {
				throw new Error(result.error.message || "Failed to send verification code")
			}
			toast.success("Verification code sent to your email")
		} catch (sendError) {
			toast.error(
				sendError instanceof Error ? sendError.message : "Failed to send verification code"
			)
		} finally {
			setIsSendingTwoFactorCode(false)
		}
	}

	const handleEnableTwoFactor = async () => {
		if (enableTwoFactorCode.length !== 6) {
			toast.error("Please enter the 6-digit code")
			return
		}

		setIsEnablingTwoFactor(true)
		try {
			const result = await authClient.twoFactor.verifyOtp({
				code: enableTwoFactorCode,
			})
			if (result.error) {
				throw new Error(result.error.message || "Failed to enable 2FA")
			}
			toast.success("Two-factor authentication enabled")
			setEnableTwoFactorModalOpen(false)
			setEnableTwoFactorCode("")
			router.refresh()
		} catch (enableError) {
			toast.error(enableError instanceof Error ? enableError.message : "Failed to enable 2FA")
		} finally {
			setIsEnablingTwoFactor(false)
		}
	}

	const handleDisableTwoFactor = async () => {
		if (!disableTwoFactorPassword.trim()) {
			toast.error("Password is required")
			return
		}

		setIsDisablingTwoFactor(true)
		try {
			const result = await authClient.twoFactor.disable({
				password: disableTwoFactorPassword,
			})
			if (result.error) {
				throw new Error(result.error.message || "Failed to disable 2FA")
			}
			toast.success("Two-factor authentication disabled")
			setDisableTwoFactorPassword("")
			setDisableTwoFactorModalOpen(false)
			router.refresh()
		} catch (disableError) {
			toast.error(disableError instanceof Error ? disableError.message : "Failed to disable 2FA")
		} finally {
			setIsDisablingTwoFactor(false)
		}
	}

	if (isLoading || !user) {
		return <WorkspacePageSkeleton pathname="/account" />
	}

	return (
		<div className="flex flex-1 flex-col gap-4 p-4 pt-4">
			<PageHeader title="Account" description="Manage your avatar and security settings." />

			{requiresPasswordChange ? (
				<div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
					Your account is marked for a required password update. Change it below to keep access
					current.
				</div>
			) : null}

			<div className="grid grid-cols-1 gap-4 md:auto-rows-fr md:grid-cols-2 xl:grid-cols-3">
				<Card className="border-border/70 md:col-span-2 xl:col-span-2">
					<CardHeader className="pb-2">
						<CardTitle>Profile Overview</CardTitle>
						<CardDescription>Your core profile details are read-only.</CardDescription>
					</CardHeader>
					<CardContent className="grid gap-4">
						<div className="border-border bg-accent flex min-w-0 items-center justify-between gap-6 rounded-2xl border p-4 sm:p-5">
							<div className="flex min-w-0 items-center gap-3 sm:gap-4">
								<button
									type="button"
									className="group rounded-full"
									onClick={() => document.getElementById("account-avatar-picker")?.click()}
								>
									<Avatar className="ring-primary/30 size-16 ring-2 transition-all group-hover:scale-[1.03]">
										<AvatarImage
											src={(avatarCleared ? null : user.image) ?? undefined}
											alt={user.name}
										/>
										<AvatarFallback>{user.name.slice(0, 2).toUpperCase()}</AvatarFallback>
									</Avatar>
								</button>
								<input
									id="account-avatar-picker"
									type="file"
									accept="image/png,image/jpeg,image/webp"
									className="hidden"
									onChange={event => {
										const pickedFile = event.target.files?.[0] ?? null
										if (!pickedFile) return
										void handleSaveAvatarFromProfileCard(pickedFile)
										event.target.value = ""
									}}
								/>
								<div>
									<p className="text-lg font-semibold leading-tight">{user.name}</p>
									<p className="text-muted-foreground break-all text-sm">{user.email}</p>
									<p className="text-muted-foreground mt-1 text-xs">
										Tap profile photo to change avatar
									</p>
								</div>
							</div>
							<BrandArtwork variant="icon" className="hidden w-14 shrink-0 md:block" decorative />
						</div>

						<div className="grid gap-3 md:grid-cols-2">
							<div className="grid gap-1.5">
								<Label>Name</Label>
								<Input value={user.name} readOnly />
							</div>
							<div className="grid gap-1.5">
								<Label>Role</Label>
								<Input
									value={accountRoleLabel({
										...user,
										isOnboardingAdmin:
											session?.user !== undefined &&
											"isOnboardingAdmin" in session.user &&
											session.user.isOnboardingAdmin === true,
									})}
									readOnly
								/>
							</div>
							<div className="grid gap-1.5 md:col-span-2">
								<Label>Address</Label>
								<Input value={user.address ?? "N/A"} readOnly />
							</div>
						</div>
					</CardContent>
				</Card>

				<Card className="border-border/70">
					<CardHeader className="pb-2">
						<CardTitle>Avatar</CardTitle>
						<CardDescription>Upload, replace, or remove your profile photo.</CardDescription>
					</CardHeader>
					<CardContent className="grid gap-4">
						<AvatarUploadField
							label="Profile Photo"
							value={avatarCleared ? null : user.image}
							file={avatarFile}
							onFileChange={file => {
								setAvatarCleared(false)
								setAvatarFile(file)
							}}
							onRemove={() => {
								setAvatarFile(null)
								setAvatarCleared(true)
							}}
							disabled={updateUserMutation.isPending}
						/>
						<Button
							className="w-full sm:w-fit"
							onClick={handleSaveAvatar}
							disabled={updateUserMutation.isPending}
						>
							{updateUserMutation.isPending ? "Saving Avatar..." : "Save Avatar"}
						</Button>
					</CardContent>
				</Card>

				<Card className="border-border/70">
					<CardHeader className="pb-2">
						<CardTitle>Two-Factor Authentication</CardTitle>
						<CardDescription>
							Optional email verification code on login. Enable this for added account security.
						</CardDescription>
					</CardHeader>
					<CardContent className="grid gap-4">
						<div className="border-border bg-muted/20 rounded-lg border p-3 text-sm">
							Status:{" "}
							<span
								className={
									twoFactorEnabled
										? "font-semibold text-emerald-500 dark:text-emerald-400"
										: "text-muted-foreground font-semibold"
								}
							>
								{twoFactorEnabled ? "Enabled" : "Disabled"}
							</span>
						</div>

						<div className="flex flex-wrap gap-2">
							{twoFactorEnabled ? (
								<Button
									variant="destructive"
									onClick={() => setDisableTwoFactorModalOpen(true)}
									disabled={isDisablingTwoFactor}
								>
									{isDisablingTwoFactor ? "Disabling..." : "Disable 2FA"}
								</Button>
							) : (
								<Button
									onClick={() => {
										setEnableTwoFactorModalOpen(true)
										setEnableTwoFactorCode("")
										void sendEnableTwoFactorCode()
									}}
									disabled={isSendingTwoFactorCode}
								>
									{isSendingTwoFactorCode ? "Sending..." : "Enable 2FA"}
								</Button>
							)}
						</div>
					</CardContent>
				</Card>

				<Card className="border-border/70 md:col-span-2 xl:col-span-2">
					<CardHeader className="pb-2">
						<CardTitle>E-Signature</CardTitle>
						<CardDescription>
							Draw or upload your clean signature for forms and approvals.
						</CardDescription>
					</CardHeader>
					<CardContent className="grid gap-4">
						<SignatureField
							label="Signature"
							value={signatureCleared ? null : (userEsign?.esign ?? null)}
							file={signatureFile}
							onFileChange={file => {
								setSignatureCleared(false)
								setSignatureFile(file)
							}}
							onRemove={() => {
								setSignatureFile(null)
								setSignatureCleared(true)
							}}
							disabled={setUserEsignMutation.isPending}
						/>
						<Button
							className="w-full sm:w-fit"
							onClick={handleSaveSignature}
							disabled={setUserEsignMutation.isPending}
						>
							{setUserEsignMutation.isPending ? "Saving Signature..." : "Save Signature"}
						</Button>
					</CardContent>
				</Card>

				<Card className="border-border/70">
					<CardHeader className="pb-2">
						<CardTitle>Change Password</CardTitle>
						<CardDescription>
							Set a new password for your account using two secure fields.
						</CardDescription>
					</CardHeader>
					<CardContent className="grid gap-4">
						<div className="grid gap-1.5">
							<Label htmlFor="current-password">Current Password</Label>
							<PasswordInput
								id="current-password"
								value={currentPassword}
								onChange={e => setCurrentPassword(e.target.value)}
							/>
						</div>
						<div className="grid gap-1.5">
							<Label htmlFor="new-password">New Password</Label>
							<PasswordInput
								id="new-password"
								value={newPassword}
								onChange={e => setNewPassword(e.target.value)}
							/>
						</div>
						<div className="grid gap-1.5">
							<Label htmlFor="confirm-password">Confirm Password</Label>
							<PasswordInput
								id="confirm-password"
								value={confirmPassword}
								onChange={e => setConfirmPassword(e.target.value)}
							/>
						</div>
						{newPassword && (
							<div className="border-muted bg-muted/20 rounded-md border p-3">
								<PasswordStrength password={newPassword} />
							</div>
						)}
						<div>
							<Button
								className="w-full sm:w-fit"
								onClick={handleChangePassword}
								disabled={resetPasswordMutation.isPending}
							>
								{resetPasswordMutation.isPending ? "Updating..." : "Update Password"}
							</Button>
						</div>
					</CardContent>
				</Card>
			</div>

			<Dialog
				open={enableTwoFactorModalOpen}
				onOpenChange={open => {
					setEnableTwoFactorModalOpen(open)
					if (!open) setEnableTwoFactorCode("")
				}}
			>
				<DialogContent className="max-w-none! w-[min(440px,calc(100vw-2rem))]">
					<DialogHeader>
						<DialogTitle>Enable Two-Factor Authentication</DialogTitle>
						<DialogDescription>
							A 6-digit code was sent to your email. Enter it to enable 2FA for login.
						</DialogDescription>
					</DialogHeader>
					<div className="grid gap-4">
						<div className="grid gap-2">
							<Label>Verification Code</Label>
							<InputOTP maxLength={6} value={enableTwoFactorCode} onChange={setEnableTwoFactorCode}>
								<InputOTPGroup>
									<InputOTPSlot index={0} />
									<InputOTPSlot index={1} />
									<InputOTPSlot index={2} />
									<InputOTPSlot index={3} />
									<InputOTPSlot index={4} />
									<InputOTPSlot index={5} />
								</InputOTPGroup>
							</InputOTP>
						</div>
					</div>
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => void sendEnableTwoFactorCode()}
							disabled={isSendingTwoFactorCode}
						>
							{isSendingTwoFactorCode ? "Sending..." : "Resend Code"}
						</Button>
						<Button
							type="button"
							onClick={handleEnableTwoFactor}
							disabled={isEnablingTwoFactor || enableTwoFactorCode.length !== 6}
						>
							{isEnablingTwoFactor ? "Enabling..." : "Verify & Enable"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<Dialog
				open={disableTwoFactorModalOpen}
				onOpenChange={open => {
					setDisableTwoFactorModalOpen(open)
					if (!open) setDisableTwoFactorPassword("")
				}}
			>
				<DialogContent className="max-w-none! w-[min(440px,calc(100vw-2rem))]">
					<DialogHeader>
						<DialogTitle>Disable Two-Factor Authentication</DialogTitle>
						<DialogDescription>Enter your current password to disable 2FA.</DialogDescription>
					</DialogHeader>
					<div className="grid gap-2">
						<Label htmlFor="disable-2fa-password">Current Password</Label>
						<PasswordInput
							id="disable-2fa-password"
							value={disableTwoFactorPassword}
							onChange={event => setDisableTwoFactorPassword(event.target.value)}
							disabled={isDisablingTwoFactor}
						/>
					</div>
					<DialogFooter>
						<Button
							variant="outline"
							onClick={() => setDisableTwoFactorModalOpen(false)}
							disabled={isDisablingTwoFactor}
						>
							Cancel
						</Button>
						<Button
							variant="destructive"
							onClick={handleDisableTwoFactor}
							disabled={isDisablingTwoFactor}
						>
							{isDisablingTwoFactor ? "Disabling..." : "Disable 2FA"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	)
}
