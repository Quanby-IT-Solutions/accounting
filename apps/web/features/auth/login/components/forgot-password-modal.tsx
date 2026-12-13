"use client"

import { useMemo, useState, type FormEvent } from "react"
import Link from "next/link"
import { toast } from "sonner"

import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"

import { useRequestForgotPasswordMutation } from "../api/login.hooks"

interface ForgotPasswordModalProps {
	open: boolean
	onOpenChange: (open: boolean) => void
	defaultEmail?: string
}

function getErrorMessage(error: unknown): string {
	if (error instanceof Error && error.message.trim()) {
		const lower = error.message.toLowerCase()
		if (lower.includes("invalid") && lower.includes("email")) return "Not a valid email"
		return error.message
	}

	const errorRecord =
		typeof error === "object" && error !== null ? (error as Record<string, unknown>) : null
	if (!errorRecord) return "Unable to send reset link"

	const message = errorRecord["message"]
	if (typeof message === "string" && message.trim()) {
		const lower = message.toLowerCase()
		if (lower.includes("invalid") && lower.includes("email")) return "Not a valid email"
		if (lower.includes("internal server error")) return "Unable to send reset link"
		return message
	}

	const data = errorRecord["data"]
	if (typeof data === "object" && data !== null) {
		const dataRecord = data as Record<string, unknown>
		const nestedMessage = dataRecord["message"]
		if (typeof nestedMessage === "string" && nestedMessage.trim()) {
			const lower = nestedMessage.toLowerCase()
			if (lower.includes("invalid") && lower.includes("email")) return "Not a valid email"
			return nestedMessage
		}
	}

	return "Unable to send reset link"
}

export function ForgotPasswordModal({
	open,
	onOpenChange,
	defaultEmail = "",
}: ForgotPasswordModalProps) {
	const [email, setEmail] = useState(defaultEmail)
	const requestForgotPassword = useRequestForgotPasswordMutation()

	const isEmailValid = useMemo(() => /^\S+@\S+\.\S+$/.test(email.trim()), [email])

	const handleClose = (nextOpen: boolean) => {
		onOpenChange(nextOpen)
		if (!nextOpen) {
			setEmail(defaultEmail)
		}
	}

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault()

		const normalizedEmail = email.trim().toLowerCase()
		if (!normalizedEmail) {
			toast.error("Email is required")
			return
		}

		if (!isEmailValid) {
			toast.error("Please enter a valid email address")
			return
		}

		try {
			await requestForgotPassword.mutateAsync({ email: normalizedEmail })
			toast.success("If email recovery is available, you’ll receive a reset link.")
			handleClose(false)
		} catch (error) {
			toast.error(getErrorMessage(error))
		}
	}

	return (
		<Dialog open={open} onOpenChange={handleClose}>
			<DialogContent className="w-[min(480px,calc(100vw-2rem))] !max-w-none">
				<form className="space-y-4" onSubmit={handleSubmit}>
					<DialogHeader>
						<DialogTitle>Forgot Password</DialogTitle>
						<DialogDescription>
							Enter your account email. If email recovery is available, we’ll send a reset link. If
							you need help,{" "}
							<Link href="/contact" className="underline underline-offset-4">
								contact support
							</Link>
							.
						</DialogDescription>
					</DialogHeader>

					<div className="grid gap-2">
						<Label htmlFor="forgot-password-email">Email</Label>
						<Input
							id="forgot-password-email"
							type="email"
							placeholder="name@gmail.com"
							value={email}
							onChange={event => setEmail(event.target.value)}
							autoComplete="email"
							disabled={requestForgotPassword.isPending}
						/>
					</div>

					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => handleClose(false)}
							disabled={requestForgotPassword.isPending}
						>
							Cancel
						</Button>
						<Button type="submit" disabled={requestForgotPassword.isPending || !isEmailValid}>
							{requestForgotPassword.isPending ? "Sending..." : "Send Reset Link"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	)
}
