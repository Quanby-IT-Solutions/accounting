"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { SecurityCheckIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useForm } from "@tanstack/react-form"
import { createPortal } from "react-dom"
import { toast } from "sonner"

import { Button } from "@/core/components/ui/button"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/core/components/ui/field"
import { Input } from "@/core/components/ui/input"
import { cn } from "@/core/lib/utils"
import { takeSignOutNotice } from "@/features/auth/api/session.hooks"
import { GoogleSignInButton } from "@/features/auth/components/google-sign-in-button"
import { PasswordInput } from "@/features/auth/components/password-input"

import { useLoginMutation } from "../api/login.hooks"
import { LoginSchema } from "../api/login.schema"
import { ForgotPasswordModal } from "./forgot-password-modal"
import styles from "./login-form.module.css"

export function LoginForm({
	className,
	registered = false,
	googleFailed = false,
	googleError,
	returnTo,
	...props
}: React.ComponentProps<"div"> & {
	registered?: boolean
	googleFailed?: boolean
	googleError?: string
	returnTo?: string
}) {
	const { mutateAsync: login, isPending, isError, error } = useLoginMutation()
	const [isReady, setIsReady] = useState(false)
	useEffect(() => setIsReady(true), [])
	// A warning from the sign-out that just reloaded this tab (shared devices).
	useEffect(() => {
		const notice = takeSignOutNotice()
		if (notice) toast.error(notice)
	}, [])
	const [forgotPasswordOpen, setForgotPasswordOpen] = useState(false)
	const [isCheckingProfile, setIsCheckingProfile] = useState(false)

	const form = useForm({
		defaultValues: {
			email: "",
			password: "",
		},
		validators: {
			onSubmit: LoginSchema,
		},
		onSubmit: async ({ value }) => {
			setIsCheckingProfile(true)
			try {
				await login(value)
			} catch {
				setIsCheckingProfile(false)
			}
		},
	})

	return (
		<div
			className={cn(styles.form, "flex flex-col text-[var(--auth-foreground)]", className)}
			{...props}
		>
			{isCheckingProfile ? createPortal(<CheckingProfileOverlay />, document.body) : null}
			<form
				className="w-full"
				onSubmit={event => {
					event.preventDefault()
					form.handleSubmit()
				}}
				onKeyDownCapture={event => {
					if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
						event.preventDefault()
						window.requestAnimationFrame(() => void form.handleSubmit())
					}
				}}
			>
				<div className={styles.formHeader}>
					<h1>Welcome back.</h1>
					<p>Sign in to manage your application or access your company’s accounting workspace.</p>
				</div>

				<FieldGroup className="w-full gap-5">
					{registered ? (
						<p role="status" className={styles.registeredMessage}>
							Your account was created. Sign in to continue.
						</p>
					) : null}
					{isError ? (
						<div
							role="alert"
							className="rounded-xl border border-[var(--auth-error-border)] bg-[var(--auth-error-background)] p-3 text-xs text-[var(--auth-error-foreground)]"
						>
							{error instanceof Error ? error.message : "An unexpected error occurred"}
						</div>
					) : null}

					<form.Field
						name="email"
						children={field => {
							const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid
							return (
								<Field data-invalid={isInvalid} className="gap-0">
									<FieldLabel className={cn(styles.fieldLabel, "mb-2")} htmlFor={field.name}>
										Email
									</FieldLabel>
									<div className="relative">
										<Input
											id={field.name}
											name={field.name}
											type="email"
											value={field.state.value}
											onBlur={field.handleBlur}
											onChange={event => field.handleChange(event.target.value)}
											aria-invalid={isInvalid}
											placeholder="you@company.com"
											autoComplete="email"
											required
											disabled={!isReady || isPending}
											className={styles.input}
										/>
									</div>
									{isInvalid ? (
										<FieldError className="mt-2" errors={field.state.meta.errors} />
									) : null}
								</Field>
							)
						}}
					/>

					<form.Field
						name="password"
						children={field => {
							const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid
							return (
								<Field data-invalid={isInvalid} className="gap-0">
									<div className="mb-2 flex items-center justify-between">
										<FieldLabel className={styles.fieldLabel} htmlFor={field.name}>
											Password
										</FieldLabel>
										<Button
											type="button"
											variant="link"
											onClick={() => setForgotPasswordOpen(true)}
											className={styles.forgotButton}
										>
											Forgot password?
										</Button>
									</div>
									<div className={cn(styles.passwordField, "relative")}>
										<PasswordInput
											id={field.name}
											name={field.name}
											value={field.state.value}
											onBlur={field.handleBlur}
											onChange={event => field.handleChange(event.target.value)}
											aria-invalid={isInvalid}
											required
											autoComplete="current-password"
											disabled={!isReady || isPending}
											placeholder="Enter your password"
											className={cn(styles.input, "pr-12")}
										/>
									</div>
									{isInvalid ? (
										<FieldError className="mt-2" errors={field.state.meta.errors} />
									) : null}
								</Field>
							)
						}}
					/>

					<Field>
						<Button
							type="submit"
							disabled={!isReady || isPending || isCheckingProfile}
							aria-busy={isPending || isCheckingProfile}
							size="lg"
							className={styles.submitButton}
						>
							{isPending ? "Signing in..." : "Sign in with email"}
						</Button>
					</Field>
					<GoogleSignInButton
						returnTo={returnTo}
						callbackFailed={googleFailed}
						callbackError={googleError}
						disabled={isPending || isCheckingProfile}
					/>
				</FieldGroup>

				<p className={styles.accountLink}>
					Don’t have an account? <Link href="/register">Create an account</Link>
				</p>
				<div className={styles.securityNote}>
					<HugeiconsIcon
						icon={SecurityCheckIcon}
						className="size-3.5 shrink-0"
						strokeWidth={2}
						aria-hidden="true"
					/>
					<span>Secure access to your company workspace</span>
				</div>
			</form>

			<ForgotPasswordModal
				open={forgotPasswordOpen}
				onOpenChange={setForgotPasswordOpen}
				defaultEmail={form.state.values.email}
			/>
		</div>
	)
}

function CheckingProfileOverlay() {
	return (
		<div
			role="status"
			aria-live="polite"
			aria-labelledby="login-profile-loading-title"
			className="fixed inset-0 z-50 grid place-items-center bg-[var(--auth-overlay)] px-6 text-[var(--auth-foreground)] backdrop-blur-md"
		>
			<div className="flex w-full max-w-[320px] flex-col items-center text-center">
				<div className="relative grid size-24 place-items-center">
					<div className="border-[var(--auth-primary)]/20 absolute inset-0 rounded-full border-2" />
					<div className="absolute inset-2 animate-spin rounded-full border-2 border-transparent border-r-[var(--auth-success)] border-t-[var(--auth-primary-hover)] motion-reduce:animate-none" />
					<div className="bg-[var(--auth-primary)]/15 absolute inset-5 animate-pulse rounded-full motion-reduce:animate-none" />
					<div className="size-9 rounded-full bg-[var(--auth-primary)] shadow-[var(--auth-spinner-shadow)]" />
				</div>
				<div className="mt-5 space-y-2">
					<h2
						id="login-profile-loading-title"
						className="text-lg font-black tracking-normal text-[var(--auth-foreground)]"
					>
						Checking your profile
					</h2>
					<p className="text-sm text-[var(--auth-muted)]">
						Preparing your workspace and setup status.
					</p>
				</div>
				<div className="mt-6 flex gap-1.5" aria-hidden="true">
					<span className="size-2 animate-bounce rounded-full bg-[var(--auth-primary)] [animation-delay:-180ms] motion-reduce:animate-none" />
					<span className="size-2 animate-bounce rounded-full bg-[var(--auth-success)] [animation-delay:-90ms] motion-reduce:animate-none" />
					<span className="size-2 animate-bounce rounded-full bg-[var(--auth-primary-hover)] motion-reduce:animate-none" />
				</div>
			</div>
		</div>
	)
}
