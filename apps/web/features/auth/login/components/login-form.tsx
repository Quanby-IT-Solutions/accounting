"use client"

import { useState } from "react"
import { useForm } from "@tanstack/react-form"
import { toast } from "sonner"

import { Button } from "@/core/components/ui/button"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/core/components/ui/field"
import { Input } from "@/core/components/ui/input"
import { cn } from "@/core/lib/utils"
import { authClient } from "@/services/better-auth/auth-client"
import { getReadableErrorMessage } from "@/services/tanstack-query/mutation-toast"
import { PasswordInput } from "@/features/auth/components/password-input"
import { GoogleIcon } from "@/features/auth/components/social-icons"

import { useLoginMutation } from "../api/login.hooks"
import { LoginSchema } from "../api/login.schema"
import { ForgotPasswordModal } from "./forgot-password-modal"

const DEMO_ACCOUNTS = [
	{
		label: "Complete demo",
		email: "admin@quanby.com",
	},
	{
		label: "Setup demo",
		email: "setup@quanbyit.com",
	},
	{
		label: "Chrisma setup",
		email: "chrisma@quanbyit.com",
	},
] as const

export function LoginForm({ className, ...props }: React.ComponentProps<"div">) {
	const { mutateAsync: login, isPending, isError, error } = useLoginMutation()
	const [forgotPasswordOpen, setForgotPasswordOpen] = useState(false)
	const [isCheckingProfile, setIsCheckingProfile] = useState(false)

	async function quickLogin(email: string) {
		setIsCheckingProfile(true)
		try {
			await login({ email, password: "password123" })
		} catch {
			setIsCheckingProfile(false)
		}
	}

	async function handleGoogleClick() {
		const loadingId = toast.loading("Redirecting to Google sign in...")
		try {
			await authClient.signIn.social({ provider: "google" })
		} catch (socialError) {
			toast.error(getReadableErrorMessage(socialError, "Google sign in failed."), {
				id: loadingId,
			})
			return
		}
		toast.success("Opening Google sign in...", { id: loadingId })
	}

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
		<div className={cn("flex flex-col text-[var(--auth-foreground)]", className)} {...props}>
			{isCheckingProfile ? <CheckingProfileOverlay /> : null}
			<form
				className="mx-auto w-full"
				onSubmit={e => {
					e.preventDefault()
					form.handleSubmit()
				}}
				onKeyDownCapture={e => {
					if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
						e.preventDefault()
						window.requestAnimationFrame(() => void form.handleSubmit())
					}
				}}
			>
				<div className="mb-7">
					<div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[var(--auth-badge-border)] bg-[var(--auth-badge-background)] px-3 py-1.5 text-[10px] font-bold tracking-[0.18em] text-[var(--auth-badge-foreground)] uppercase">
						<span className="size-1.5 rounded-full bg-[var(--auth-badge-dot)] shadow-[var(--auth-badge-dot-shadow)]" />
						Welcome back
					</div>
					<h1 className="text-3xl leading-tight font-semibold tracking-[-0.04em] text-[var(--auth-foreground)]">
						Sign in to <span className="text-[var(--auth-title-accent)]">QAcctg</span>
					</h1>
					<p className="mt-3 text-sm leading-6 text-[var(--auth-muted)]">
						Access your journals, reports, and accounting workspace.
					</p>
				</div>

				<div className="rounded-2xl border border-[var(--auth-border)] bg-[var(--auth-surface)] p-5 shadow-[var(--auth-card-shadow)] sm:p-6">
					<div className="mb-6 grid grid-cols-2 rounded-xl border border-[var(--auth-tab-border)] bg-[var(--auth-surface-muted)] p-1 text-sm font-medium text-[var(--auth-soft)]">
						<span className="rounded-lg bg-[var(--auth-background)] px-4 py-2.5 text-center text-[var(--auth-foreground)] shadow-[var(--auth-tab-shadow)]">
							Sign in
						</span>
						<span className="px-4 py-2.5 text-center">Sign up</span>
					</div>

					<FieldGroup className="w-full space-y-5">
						{isError && (
							<div className="rounded-xl border border-[var(--auth-error-border)]/40 bg-[var(--auth-error-background)] p-3 text-xs text-[var(--auth-error-foreground)]">
								{error instanceof Error ? error.message : "An unexpected error occurred"}
							</div>
						)}

						<form.Field
							name="email"
							children={field => {
								const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid
								return (
									<Field data-invalid={isInvalid}>
										<FieldLabel
											className="mb-2 text-xs font-medium text-[var(--auth-label)]"
											htmlFor={field.name}
										>
											Email Address
										</FieldLabel>
										<Input
											id={field.name}
											name={field.name}
											type="email"
											value={field.state.value}
											onBlur={field.handleBlur}
											onChange={e => field.handleChange(e.target.value)}
											aria-invalid={isInvalid}
											placeholder="you@company.com"
											autoComplete="email"
											required
											disabled={isPending}
											className="h-12 rounded-xl border-[var(--auth-border)] bg-[var(--auth-surface-muted)] px-4 text-sm text-[var(--auth-foreground)] shadow-none placeholder:text-[var(--auth-placeholder)] focus-visible:border-[var(--auth-focus)] focus-visible:ring-[var(--auth-focus)]/20"
										/>
										{isInvalid && <FieldError errors={field.state.meta.errors} />}
									</Field>
								)
							}}
						/>

						<form.Field
							name="password"
							children={field => {
								const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid
								return (
									<Field data-invalid={isInvalid}>
										<div className="mb-2 flex items-center justify-between">
											<FieldLabel
												className="text-xs font-medium text-[var(--auth-label)]"
												htmlFor={field.name}
											>
												Password
											</FieldLabel>
											<Button
												type="button"
												variant="link"
												onClick={() => setForgotPasswordOpen(true)}
												className="h-auto p-0 text-xs font-medium text-[var(--auth-primary-soft)] normal-case hover:text-[var(--auth-foreground)]"
											>
												Forgot password?
											</Button>
										</div>
										<PasswordInput
											id={field.name}
											name={field.name}
											value={field.state.value}
											onBlur={field.handleBlur}
											onChange={e => field.handleChange(e.target.value)}
											aria-invalid={isInvalid}
											required
											autoComplete="current-password"
											disabled={isPending}
											placeholder="Enter your password"
											className="h-12 rounded-xl border-[var(--auth-border)] bg-[var(--auth-surface-muted)] px-4 text-sm text-[var(--auth-foreground)] shadow-none placeholder:text-[var(--auth-placeholder)] focus-visible:border-[var(--auth-focus)] focus-visible:ring-[var(--auth-focus)]/20"
										/>
										{isInvalid && <FieldError errors={field.state.meta.errors} />}
									</Field>
								)
							}}
						/>

						<Field>
							<Button
								type="submit"
								disabled={isPending || isCheckingProfile}
								aria-busy={isPending || isCheckingProfile}
								size="lg"
								className="text-primary-foreground h-12 w-full rounded-xl bg-[var(--auth-primary)] text-sm font-bold shadow-[var(--auth-primary-shadow)] hover:cursor-pointer hover:bg-[var(--auth-primary-hover)]"
							>
								{isPending ? "Signing in..." : "Sign in with email"}
							</Button>

							<div className="flex items-center gap-3 py-1">
								<div className="h-px flex-1 bg-[var(--auth-border)]" />
								<span className="text-[10px] font-bold tracking-[0.18em] text-[var(--auth-soft)] uppercase">
									or
								</span>
								<div className="h-px flex-1 bg-[var(--auth-border)]" />
							</div>

							<Button
								type="button"
								variant="outline"
								onClick={() => void handleGoogleClick()}
								disabled={isPending}
								className="h-11 w-full rounded-xl border-[var(--auth-border)] bg-[var(--auth-surface-muted)] text-sm font-medium text-[var(--auth-google-foreground)] shadow-none hover:border-[var(--auth-hover-border)] hover:bg-[var(--auth-hover-surface)]"
							>
								<GoogleIcon />
								Continue with Google
							</Button>

							<details className="group rounded-xl border border-[var(--auth-border-subtle)] bg-[var(--auth-surface-subtle)] px-3.5 py-3 text-xs text-[var(--auth-demo-foreground)]">
								<summary className="cursor-pointer list-none font-medium text-[var(--auth-demo-title)] transition-colors outline-none group-open:mb-3 hover:text-[var(--auth-foreground)] focus-visible:ring-2 focus-visible:ring-[var(--auth-badge-dot)]">
									Demo access
								</summary>
								<div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
									<span className="mr-1">Use a prepared workspace:</span>
									{DEMO_ACCOUNTS.map((account, index) => (
										<span key={account.email} className="inline-flex items-center gap-1">
											<Button
												type="button"
												disabled={isPending}
												onClick={() => void quickLogin(account.email)}
												aria-label={
													index === 0 ? "Super Administrator demo" : `${account.label} demo`
												}
												className="h-auto p-0 text-xs font-semibold text-[var(--auth-demo-link)] hover:text-[var(--auth-foreground)]"
											>
												{account.label}
											</Button>
											{index < DEMO_ACCOUNTS.length - 1 ? (
												<span className="text-[var(--auth-demo-separator)]">·</span>
											) : null}
										</span>
									))}
								</div>
							</details>
						</Field>
					</FieldGroup>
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
		<div className="fixed inset-0 z-50 grid place-items-center bg-[var(--auth-overlay)] px-6 text-[var(--auth-foreground)] backdrop-blur-md">
			<div className="flex w-full max-w-[320px] flex-col items-center text-center">
				<div className="relative grid size-24 place-items-center">
					<div className="absolute inset-0 rounded-full border-2 border-[var(--auth-primary)]/20" />
					<div className="absolute inset-2 animate-spin rounded-full border-2 border-transparent border-t-[var(--auth-primary-hover)] border-r-[var(--auth-success)]" />
					<div className="absolute inset-5 animate-pulse rounded-full bg-[var(--auth-primary)]/15" />
					<div className="size-9 rounded-full bg-[var(--auth-primary)] shadow-[var(--auth-spinner-shadow)]" />
				</div>
				<div className="mt-5 space-y-2">
					<h2 className="text-lg font-black tracking-normal text-[var(--auth-foreground)]">
						Checking your profile
					</h2>
					<p className="text-sm text-[var(--auth-muted)]">
						Preparing your workspace and setup status.
					</p>
				</div>
				<div className="mt-6 flex gap-1.5" aria-hidden="true">
					<span className="size-2 animate-bounce rounded-full bg-[var(--auth-primary)] [animation-delay:-180ms]" />
					<span className="size-2 animate-bounce rounded-full bg-[var(--auth-success)] [animation-delay:-90ms]" />
					<span className="size-2 animate-bounce rounded-full bg-[var(--auth-primary-hover)]" />
				</div>
			</div>
		</div>
	)
}
