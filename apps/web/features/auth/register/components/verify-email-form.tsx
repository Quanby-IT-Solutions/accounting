"use client"

import { useRef, useState, type FormEvent } from "react"
import Link from "next/link"

import { Button } from "@/core/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/core/components/ui/field"
import { Input } from "@/core/components/ui/input"
import { getAuthErrorMessage } from "@/features/auth/api/auth-error"
import { PasswordInput } from "@/features/auth/components/password-input"
import styles from "@/features/auth/login/components/login-form.module.css"

type VerificationAction = "verify" | "resend"

export function VerifyEmailForm() {
	const emailRef = useRef<HTMLInputElement>(null)
	const requestInFlight = useRef(false)
	const [pending, setPending] = useState<VerificationAction>()
	const [error, setError] = useState("")
	const [notice, setNotice] = useState("")

	async function request(action: VerificationAction, fields: Record<string, string>) {
		if (requestInFlight.current) return
		requestInFlight.current = true
		setPending(action)
		setError("")
		setNotice("")
		try {
			const response = await fetch(`/api/v1/registration/${action}`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(fields),
			})
			if (!response.ok) {
				const body: unknown = await response.json().catch(() => null)
				setError(
					getAuthErrorMessage(
						body ?? { status: response.status },
						action === "verify" ? "Unable to verify your email." : "Unable to send a new code."
					)
				)
				return
			}
			if (action === "verify") {
				window.location.assign("/login?verified=1&redirect=%2Fonboarding")
			} else {
				setNotice("If this account is waiting for verification, a new code will be sent.")
			}
		} catch {
			setError("The verification service is unavailable. Please try again.")
		} finally {
			requestInFlight.current = false
			setPending(undefined)
		}
	}

	function verify(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		const form = new FormData(event.currentTarget)
		void request("verify", {
			email: String(form.get("email") ?? "")
				.trim()
				.toLowerCase(),
			password: String(form.get("password") ?? ""),
			code: String(form.get("code") ?? "").trim(),
		})
	}

	function resend() {
		const email = emailRef.current
		if (email?.reportValidity()) void request("resend", { email: email.value.trim().toLowerCase() })
	}

	return (
		<form className={styles.form} onSubmit={verify}>
			<div className={styles.formHeader}>
				<h1>Verify your email.</h1>
				<p>Enter the six-digit code sent to your email and the password you created.</p>
			</div>
			<FieldGroup className="gap-5">
				{notice ? (
					<p className={styles.registeredMessage} role="status">
						{notice}
					</p>
				) : null}
				{error ? (
					<p
						className="rounded-xl border border-[var(--auth-error-border)] bg-[var(--auth-error-background)] p-3 text-sm text-[var(--auth-error-foreground)]"
						role="alert"
					>
						{error}
					</p>
				) : null}
				<Field>
					<FieldLabel className={styles.fieldLabel} htmlFor="verification-email">
						Email
					</FieldLabel>
					<Input
						ref={emailRef}
						id="verification-email"
						name="email"
						type="email"
						autoComplete="email"
						required
						className={styles.input}
						disabled={Boolean(pending)}
					/>
				</Field>
				<Field>
					<FieldLabel className={styles.fieldLabel} htmlFor="verification-password">
						Password
					</FieldLabel>
					<div className={styles.passwordField}>
						<PasswordInput
							id="verification-password"
							name="password"
							autoComplete="current-password"
							required
							className={styles.input}
							disabled={Boolean(pending)}
						/>
					</div>
				</Field>
				<Field>
					<FieldLabel className={styles.fieldLabel} htmlFor="verification-code">
						Verification code
					</FieldLabel>
					<Input
						id="verification-code"
						name="code"
						inputMode="numeric"
						autoComplete="one-time-code"
						pattern="[0-9]{6}"
						maxLength={6}
						required
						className={styles.input}
						disabled={Boolean(pending)}
					/>
				</Field>
				<Button type="submit" className={styles.submitButton} disabled={Boolean(pending)}>
					{pending === "verify" ? "Verifying…" : "Verify email"}
				</Button>
				<button
					type="button"
					className={styles.forgotButton}
					onClick={resend}
					disabled={Boolean(pending)}
				>
					{pending === "resend" ? "Sending code…" : "Send a new code"}
				</button>
			</FieldGroup>
			<p className={styles.accountLink}>
				Already verified? <Link href="/login">Sign in</Link>
				<br />
				Need an account? <Link href="/register">Create an account</Link>
			</p>
		</form>
	)
}
