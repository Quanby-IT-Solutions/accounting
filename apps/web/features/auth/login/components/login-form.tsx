"use client"

import { useEffect, useState } from "react"
import { LockIcon, Mail01Icon, SecurityCheckIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useForm } from "@tanstack/react-form"

import { Button } from "@/core/components/ui/button"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/core/components/ui/field"
import { Input } from "@/core/components/ui/input"
import { cn } from "@/core/lib/utils"
import { AuthPageNavigation } from "@/features/auth/components/auth-page-navigation"
import { PasswordInput } from "@/features/auth/components/password-input"

import { useLoginMutation } from "../api/login.hooks"
import { LoginSchema } from "../api/login.schema"
import { ForgotPasswordModal } from "./forgot-password-modal"

export function LoginForm({
	className,
	registered = false,
	...props
}: React.ComponentProps<"div"> & { registered?: boolean }) {
	const { mutateAsync: login, isPending, isError, error } = useLoginMutation()
	const [isReady, setIsReady] = useState(false)
	useEffect(() => setIsReady(true), [])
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
		<div className={cn("flex flex-col text-[var(--auth-foreground)]", className)} {...props}>
			{isCheckingProfile ? <CheckingProfileOverlay /> : null}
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
				<div className="mb-8">
					<div className="mb-5 inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-[var(--auth-badge-foreground)]">
						<span className="size-1.5 rounded-full bg-[var(--auth-badge-dot)]" />
						Welcome back
					</div>
					<h1 className="text-[clamp(2rem,3vw,2.5rem)] font-semibold leading-[1.05] tracking-[-0.05em] text-[var(--auth-foreground)]">
						Sign in to <span className="text-[var(--auth-title-accent)]">QAccounting</span>
					</h1>
					<p className="mt-3 text-[15px] leading-6 text-[var(--auth-muted)]">
						Access your journals, reports, and accounting workspace.
					</p>
				</div>

				<AuthPageNavigation active="login" />

				<FieldGroup className="w-full space-y-5">
					{registered ? (
						<p role="status" className="rounded-lg border p-3 text-sm">
							Your account was created. Please sign in to continue.
						</p>
					) : null}
					{isError ? (
						<div
							role="alert"
							className="border-[var(--auth-error-border)]/40 rounded-lg border bg-[var(--auth-error-background)] p-3 text-xs text-[var(--auth-error-foreground)]"
						>
							{error instanceof Error ? error.message : "An unexpected error occurred"}
						</div>
					) : null}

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
									<div className="relative">
										<HugeiconsIcon
											icon={Mail01Icon}
											className="pointer-events-none absolute left-4 top-1/2 z-10 size-4 -translate-y-1/2 text-[var(--auth-muted)]"
											strokeWidth={2}
										/>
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
											className="h-13 focus-visible:ring-[var(--auth-focus)]/15 rounded-[10px] border-[var(--auth-border)] bg-[var(--auth-surface)] pl-11 pr-4 text-[15px] text-[var(--auth-foreground)] shadow-none placeholder:text-[var(--auth-placeholder)] focus-visible:border-[var(--auth-focus)] dark:bg-[var(--auth-surface)] dark:disabled:bg-[var(--auth-surface-muted)]"
										/>
									</div>
									{isInvalid ? <FieldError errors={field.state.meta.errors} /> : null}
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
											className="h-auto p-0 text-xs font-medium normal-case text-[var(--auth-primary-soft)] hover:text-[var(--auth-foreground)]"
										>
											Forgot password?
										</Button>
									</div>
									<div className="relative">
										<HugeiconsIcon
											icon={LockIcon}
											className="pointer-events-none absolute left-4 top-1/2 z-10 size-4 -translate-y-1/2 text-[var(--auth-muted)]"
											strokeWidth={2}
										/>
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
											className="h-13 focus-visible:ring-[var(--auth-focus)]/15 rounded-[10px] border-[var(--auth-border)] bg-[var(--auth-surface)] pl-11 pr-10 text-[15px] text-[var(--auth-foreground)] shadow-none placeholder:text-[var(--auth-placeholder)] focus-visible:border-[var(--auth-focus)] dark:bg-[var(--auth-surface)] dark:disabled:bg-[var(--auth-surface-muted)]"
										/>
									</div>
									{isInvalid ? <FieldError errors={field.state.meta.errors} /> : null}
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
							className="text-primary-foreground h-13 w-full rounded-[10px] bg-[var(--auth-primary)] text-sm font-bold shadow-[var(--auth-primary-shadow)] transition-transform hover:translate-y-[-1px] hover:cursor-pointer hover:bg-[var(--auth-primary-hover)]"
						>
							{isPending ? "Signing in..." : "Sign in with email"}
						</Button>

						<div className="flex items-start justify-center gap-2 px-3 text-center text-[11px] leading-5 text-[var(--auth-soft)]">
							<HugeiconsIcon
								icon={SecurityCheckIcon}
								className="mt-0.5 size-4 shrink-0 text-[var(--auth-success)]"
								strokeWidth={2}
							/>
							<span>
								Your accounting workspace, in one place.
								<br />
								Sign in securely with your email and password.
							</span>
						</div>
					</Field>
				</FieldGroup>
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
					<div className="border-[var(--auth-primary)]/20 absolute inset-0 rounded-full border-2" />
					<div className="absolute inset-2 animate-spin rounded-full border-2 border-transparent border-r-[var(--auth-success)] border-t-[var(--auth-primary-hover)]" />
					<div className="bg-[var(--auth-primary)]/15 absolute inset-5 animate-pulse rounded-full" />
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
