"use client"

import { useState } from "react"
import Link from "next/link"
import {
	ArrowRight01Icon,
	Building03Icon,
	LockIcon,
	Mail01Icon,
	SecurityCheckIcon,
	UserMultiple02Icon,
	UserSettings01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useForm } from "@tanstack/react-form"
import { toast } from "sonner"

import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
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
		description: "Explore a fully prepared accounting and BIR workspace.",
		email: "admin@quanby.com",
		role: "Super Administrator",
		icon: Building03Icon,
	},
	{
		label: "Setup demo",
		description: "Continue through the guided company setup experience.",
		email: "setup@quanbyit.com",
		role: "Company setup",
		icon: UserSettings01Icon,
	},
	{
		label: "Chrisma setup",
		description: "Review a prepared organization profile and setup flow.",
		email: "chrisma@quanbyit.com",
		role: "Organization setup",
		icon: UserMultiple02Icon,
	},
] as const

export function LoginForm({ className, ...props }: React.ComponentProps<"div">) {
	const { mutateAsync: login, isPending, isError, error } = useLoginMutation()
	const [forgotPasswordOpen, setForgotPasswordOpen] = useState(false)
	const [demoAccountsOpen, setDemoAccountsOpen] = useState(false)
	const [isCheckingProfile, setIsCheckingProfile] = useState(false)

	async function quickLogin(email: string) {
		setDemoAccountsOpen(false)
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
					<div className="mb-5 inline-flex items-center gap-2 text-[10px] font-bold tracking-[0.2em] text-[var(--auth-badge-foreground)] uppercase">
						<span className="size-1.5 rounded-full bg-[var(--auth-badge-dot)]" />
						Welcome back
					</div>
					<h2 className="text-[clamp(2rem,3vw,2.5rem)] leading-[1.05] font-semibold tracking-[-0.05em] text-[var(--auth-foreground)]">
						Sign in to <span className="text-[var(--auth-title-accent)]">QAcctg</span>
					</h2>
					<p className="mt-3 text-[15px] leading-6 text-[var(--auth-muted)]">
						Access your journals, reports, and accounting workspace.
					</p>
				</div>

				<div className="mb-7 grid grid-cols-2 border-b border-[var(--auth-tab-border)] text-sm font-medium">
					<span className="relative px-4 py-3 text-center text-[var(--auth-foreground)] after:absolute after:right-0 after:-bottom-px after:left-0 after:h-0.5 after:bg-[var(--auth-title-accent)]">
						Sign in
					</span>
					<Link
						href="/register"
						className="px-4 py-3 text-center text-[var(--auth-soft)] transition-colors hover:text-[var(--auth-foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--auth-focus)]"
					>
						Sign up
					</Link>
				</div>

				<FieldGroup className="w-full space-y-5">
					{isError ? (
						<div className="rounded-lg border border-[var(--auth-error-border)]/40 bg-[var(--auth-error-background)] p-3 text-xs text-[var(--auth-error-foreground)]">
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
											className="pointer-events-none absolute top-1/2 left-4 z-10 size-4 -translate-y-1/2 text-[var(--auth-muted)]"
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
											disabled={isPending}
											className="h-13 rounded-[10px] border-[var(--auth-border)] bg-white pr-4 pl-11 text-[15px] text-[var(--auth-foreground)] shadow-none placeholder:text-[var(--auth-placeholder)] focus-visible:border-[var(--auth-focus)] focus-visible:ring-[var(--auth-focus)]/15 dark:bg-white dark:disabled:bg-[var(--auth-surface-muted)]"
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
											className="h-auto p-0 text-xs font-medium text-[var(--auth-primary-soft)] normal-case hover:text-[var(--auth-foreground)]"
										>
											Forgot password?
										</Button>
									</div>
									<div className="relative">
										<HugeiconsIcon
											icon={LockIcon}
											className="pointer-events-none absolute top-1/2 left-4 z-10 size-4 -translate-y-1/2 text-[var(--auth-muted)]"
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
											disabled={isPending}
											placeholder="Enter your password"
											className="h-13 rounded-[10px] border-[var(--auth-border)] bg-white pr-10 pl-11 text-[15px] text-[var(--auth-foreground)] shadow-none placeholder:text-[var(--auth-placeholder)] focus-visible:border-[var(--auth-focus)] focus-visible:ring-[var(--auth-focus)]/15 dark:bg-white dark:disabled:bg-[var(--auth-surface-muted)]"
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
							disabled={isPending || isCheckingProfile}
							aria-busy={isPending || isCheckingProfile}
							size="lg"
							className="text-primary-foreground h-13 w-full rounded-[10px] bg-[var(--auth-primary)] text-sm font-bold shadow-[var(--auth-primary-shadow)] transition-transform hover:translate-y-[-1px] hover:cursor-pointer hover:bg-[var(--auth-primary-hover)]"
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
							className="h-12 w-full rounded-[10px] border-[var(--auth-border)] bg-white text-sm font-medium text-[var(--auth-google-foreground)] shadow-none hover:border-[var(--auth-hover-border)] hover:bg-[var(--auth-hover-surface)] dark:border-[var(--auth-border)] dark:bg-white dark:hover:bg-[var(--auth-hover-surface)]"
						>
							<GoogleIcon />
							Continue with Google
						</Button>

						<Button
							type="button"
							variant="outline"
							aria-label="Open demo accounts"
							onClick={() => setDemoAccountsOpen(true)}
							disabled={isPending}
							className="group h-auto min-h-[76px] w-full justify-between rounded-[10px] border-[var(--auth-demo-border)] bg-[var(--auth-demo-background)] px-4 py-3 text-left text-[var(--auth-demo-foreground)] shadow-none hover:border-[var(--auth-hover-border)] hover:bg-[var(--auth-demo-hover)] dark:border-[var(--auth-demo-border)] dark:bg-[var(--auth-demo-background)] dark:hover:bg-[var(--auth-demo-hover)]"
						>
							<span className="flex min-w-0 items-center gap-3">
								<span className="grid size-9 shrink-0 place-items-center rounded-lg border border-[var(--auth-demo-icon-border)] bg-white text-[var(--auth-primary)]">
									<HugeiconsIcon icon={Building03Icon} className="size-4" strokeWidth={2} />
								</span>
								<span className="min-w-0">
									<span className="block text-xs font-semibold text-[var(--auth-demo-title)]">
										Demo access
									</span>
									<span className="mt-1 block truncate text-[11px] font-normal text-[var(--auth-demo-foreground)]">
										Choose a prepared workspace to explore QAcctg.
									</span>
								</span>
							</span>
							<HugeiconsIcon
								icon={ArrowRight01Icon}
								className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5"
								strokeWidth={2}
							/>
						</Button>

						<div className="flex items-start justify-center gap-2 px-3 text-center text-[11px] leading-5 text-[var(--auth-soft)]">
							<HugeiconsIcon
								icon={SecurityCheckIcon}
								className="mt-0.5 size-4 shrink-0 text-[var(--auth-success)]"
								strokeWidth={2}
							/>
							<span>
								Your data is encrypted and protected.
								<br />
								We never share your information.
							</span>
						</div>
					</Field>
				</FieldGroup>
			</form>

			<Dialog open={demoAccountsOpen} onOpenChange={setDemoAccountsOpen}>
				<DialogContent className="w-[min(540px,calc(100vw-2rem))] !max-w-none overflow-hidden rounded-2xl border border-[var(--auth-border)] bg-[var(--auth-surface)] p-0 text-[var(--auth-foreground)] shadow-[var(--auth-dialog-shadow)]">
					<DialogHeader className="border-b border-[var(--auth-border-subtle)] px-6 pt-6 pr-14 pb-5">
						<div className="mb-2 grid size-10 place-items-center rounded-xl bg-[var(--auth-demo-background)] text-[var(--auth-primary)]">
							<HugeiconsIcon icon={Building03Icon} className="size-5" strokeWidth={2} />
						</div>
						<DialogTitle className="text-xl font-semibold tracking-[-0.025em]">
							Choose a demo workspace
						</DialogTitle>
						<DialogDescription className="text-sm leading-6 text-[var(--auth-muted)]">
							Select an account to open a prepared QAcctg experience. No password entry is required.
						</DialogDescription>
					</DialogHeader>

					<div className="grid gap-3 p-6">
						{DEMO_ACCOUNTS.map(account => (
							<Button
								key={account.email}
								type="button"
								variant="outline"
								disabled={isPending || isCheckingProfile}
								onClick={() => void quickLogin(account.email)}
								className="group h-auto min-h-[86px] w-full justify-between rounded-xl border-[var(--auth-border)] bg-white px-4 py-3 text-left shadow-none hover:border-[var(--auth-hover-border)] hover:bg-[var(--auth-hover-surface)] dark:border-[var(--auth-border)] dark:bg-white dark:hover:bg-[var(--auth-hover-surface)]"
							>
								<span className="flex min-w-0 items-center gap-3.5">
									<span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--auth-demo-background)] text-[var(--auth-primary)]">
										<HugeiconsIcon icon={account.icon} className="size-5" strokeWidth={2} />
									</span>
									<span className="min-w-0">
										<span className="flex flex-wrap items-center gap-2">
											<span className="text-sm font-semibold text-[var(--auth-foreground)]">
												{account.label}
											</span>
											<span className="rounded-md bg-[var(--auth-surface-subtle)] px-2 py-0.5 text-[9px] font-semibold tracking-[0.08em] text-[var(--auth-muted)] uppercase">
												{account.role}
											</span>
										</span>
										<span className="mt-1 block max-w-[340px] text-[11px] leading-5 font-normal whitespace-normal text-[var(--auth-muted)]">
											{account.description}
										</span>
									</span>
								</span>
								<HugeiconsIcon
									icon={ArrowRight01Icon}
									className="size-4 shrink-0 text-[var(--auth-soft)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--auth-primary)]"
									strokeWidth={2}
								/>
							</Button>
						))}
					</div>

					<div className="flex items-center gap-2 border-t border-[var(--auth-border-subtle)] bg-[var(--auth-surface-muted)] px-6 py-4 text-[11px] leading-5 text-[var(--auth-muted)]">
						<HugeiconsIcon
							icon={LockIcon}
							className="size-4 shrink-0 text-[var(--auth-success)]"
							strokeWidth={2}
						/>
						Demo workspaces contain sample data only.
					</div>
				</DialogContent>
			</Dialog>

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
