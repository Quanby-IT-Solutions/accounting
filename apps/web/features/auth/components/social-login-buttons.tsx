"use client"

import { toast } from "sonner"

import { Button } from "@/core/components/ui/button"
import { Field } from "@/core/components/ui/field"
import { authClient } from "@/services/better-auth/auth-client"
import { getReadableErrorMessage } from "@/services/tanstack-query/mutation-toast"

import { AppleIcon, GoogleIcon, MetaIcon } from "./social-icons"

interface SocialLoginButtonsProps {
	action?: "login" | "signup"
	onAppleClick?: () => void
	onGoogleClick?: () => void
	onMetaClick?: () => void
}

export function SocialLoginButtons({
	action = "login",
	onAppleClick,
	onGoogleClick,
	onMetaClick,
}: SocialLoginButtonsProps) {
	const actionText = action === "login" ? "Login" : "Sign up"

	const handleGoogleClick = async () => {
		const loadingId = toast.loading("Redirecting to Google sign in...")
		try {
			await authClient.signIn.social({
				provider: "google",
			})
		} catch (error) {
			toast.error(getReadableErrorMessage(error, "Google sign in failed."), { id: loadingId })
			return
		}
		toast.success("Opening Google sign in...", { id: loadingId })
	}

	return (
		<Field className="grid grid-cols-3 gap-4">
			<Button
				variant="outline"
				type="button"
				onClick={onAppleClick}
				className="hover:cursor-pointer"
			>
				<AppleIcon />
				<span className="sr-only">{actionText} with Apple</span>
			</Button>
			<Button
				variant="outline"
				type="button"
				onClick={onGoogleClick ?? handleGoogleClick}
				className="hover:cursor-pointer"
			>
				<GoogleIcon />
				<span className="sr-only">{actionText} with Google</span>
			</Button>
			<Button
				variant="outline"
				type="button"
				onClick={onMetaClick}
				className="hover:cursor-pointer"
			>
				<MetaIcon />
				<span className="sr-only">{actionText} with Meta</span>
			</Button>
		</Field>
	)
}
