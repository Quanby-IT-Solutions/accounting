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
import { AppleIcon, GoogleIcon } from "@/features/auth/components/social-icons"

import { useLoginMutation } from "../api/login.hooks"
import { LoginSchema } from "../api/login.schema"
import { ForgotPasswordModal } from "./forgot-password-modal"

const DEMO_ACCOUNTS = [
	{
		label: "complete demo",
		email: "admin@quanby.com",
	},
	{
		label: "setup demo",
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
		<div className={cn("flex flex-col", className)} {...props}>
			{isCheckingProfile ? <CheckingProfileOverlay /> : null}
			<form
				className="mx-auto w-full max-w-[310px]"
				onSubmit={e => {
					e.preventDefault()
					form.handleSubmit()
				}}
				onKeyDown={e => {
					if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
						e.preventDefault()
						form.handleSubmit()
					}
				}}
			>
				<FieldGroup className="w-full space-y-3">
					<div className="mb-5 text-center">
						<h1 className="text-[1.55rem] leading-tight font-black tracking-normal text-[#204888]">
							Welcome back, Accountant!
						</h1>
						<p className="text-muted-foreground mt-2 text-[11px] font-medium">
							Good to see you again. Sign in to continue.
						</p>
					</div>

					<div className="grid gap-2">
						<Button
							type="button"
							variant="outline"
							onClick={() => void handleGoogleClick()}
							disabled={isPending}
							className="h-9 rounded-lg border border-[#204888]/10 bg-[#204888]/5 text-[12px] font-semibold text-[#204888] shadow-none hover:border-[#d72f35]/20 hover:bg-[#ff4040]/10"
						>
							<GoogleIcon />
							Log in with Google
						</Button>
						<Button
							type="button"
							variant="outline"
							onClick={() => toast.info("Apple sign in is not configured yet.")}
							disabled={isPending}
							className="h-9 rounded-lg border border-[#204888]/10 bg-[#204888]/5 text-[12px] font-semibold text-[#204888] shadow-none hover:border-[#d72f35]/20 hover:bg-[#ff4040]/10"
						>
							<AppleIcon />
							Log in with Apple
						</Button>
					</div>

					<div className="flex items-center gap-3 py-1">
						<div className="h-px flex-1 bg-[#204888]/10" />
						<span className="text-[10px] font-semibold tracking-wide text-[#d72f35] uppercase">
							or
						</span>
						<div className="h-px flex-1 bg-[#204888]/10" />
					</div>

					{isError && (
						<div className="border-destructive/30 bg-destructive/10 text-destructive rounded-lg border p-3 text-xs">
							{error instanceof Error ? error.message : "An unexpected error occurred"}
						</div>
					)}

					<form.Field
						name="email"
						children={field => {
							const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid
							return (
								<Field data-invalid={isInvalid}>
									<FieldLabel className="sr-only" htmlFor={field.name}>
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
										placeholder="Email"
										autoComplete="email"
										required
										disabled={isPending}
										className="placeholder:text-muted-foreground/60 h-10 rounded-lg border-[#204888]/15 bg-white px-4 text-[12px] shadow-none focus-visible:border-[#204888] focus-visible:ring-[#204888]/20"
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
									<FieldLabel className="sr-only" htmlFor={field.name}>
										Password
									</FieldLabel>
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
										placeholder="Password"
										className="placeholder:text-muted-foreground/60 h-10 rounded-lg border-[#204888]/15 bg-white px-4 text-[12px] shadow-none focus-visible:border-[#204888] focus-visible:ring-[#204888]/20"
									/>
									{isInvalid && <FieldError errors={field.state.meta.errors} />}
								</Field>
							)
						}}
					/>

					<Field>
						<Button
							type="submit"
							disabled={isPending}
							size="lg"
							className="h-10 w-full rounded-lg bg-[#204888] text-[12px] font-semibold text-white shadow-[0_14px_32px_rgba(32,72,136,0.22)] hover:cursor-pointer hover:bg-[#d72f35]"
						>
							{isPending ? "Signing in..." : "Login"}
						</Button>
						<div className="text-muted-foreground mt-3 flex flex-wrap items-center justify-center gap-x-1 gap-y-1 text-[11px]">
							<Button
								type="button"
								variant="link"
								onClick={() => setForgotPasswordOpen(true)}
								className="text-muted-foreground hover:text-foreground h-auto p-0 text-[11px] font-medium"
							>
								Forgot password?
							</Button>
							<span>or</span>
							{DEMO_ACCOUNTS.map((account, index) => (
								<span key={account.email} className="inline-flex items-center gap-1">
									<Button
										type="button"
										variant="link"
										disabled={isPending}
										onClick={() => void quickLogin(account.email)}
										className="h-auto p-0 text-[11px] font-medium text-[#204888] hover:text-[#d72f35]"
									>
										{account.label}
									</Button>
									{index < DEMO_ACCOUNTS.length - 1 ? <span>/</span> : null}
								</span>
							))}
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
		<div className="fixed inset-0 z-50 grid place-items-center bg-white/92 px-6 backdrop-blur-md">
			<div className="flex w-full max-w-[320px] flex-col items-center text-center">
				<div className="relative grid size-24 place-items-center">
					<div className="absolute inset-0 rounded-full border-2 border-[#204888]/10" />
					<div className="absolute inset-2 animate-spin rounded-full border-2 border-transparent border-t-[#204888] border-r-[#ff4040]" />
					<div className="absolute inset-5 animate-pulse rounded-full bg-[#204888]/8" />
					<div className="size-9 rounded-full bg-[#204888] shadow-[0_12px_34px_rgba(32,72,136,0.28)]" />
				</div>
				<div className="mt-5 space-y-2">
					<h2 className="text-lg font-black tracking-normal text-[#204888]">
						Checking your profile
					</h2>
					<p className="text-muted-foreground text-sm">
						Preparing your workspace and setup status.
					</p>
				</div>
				<div className="mt-6 flex gap-1.5" aria-hidden="true">
					<span className="size-2 animate-bounce rounded-full bg-[#204888] [animation-delay:-180ms]" />
					<span className="size-2 animate-bounce rounded-full bg-[#ff4040] [animation-delay:-90ms]" />
					<span className="size-2 animate-bounce rounded-full bg-[#ffc038]" />
				</div>
			</div>
		</div>
	)
}
