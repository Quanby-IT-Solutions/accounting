"use client"

import { useEffect, useState } from "react"
import { LockIcon, Mail01Icon, SecurityCheckIcon, UserIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useForm } from "@tanstack/react-form"

import { Button } from "@/core/components/ui/button"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/core/components/ui/field"
import { Input } from "@/core/components/ui/input"
import { cn } from "@/core/lib/utils"
import { AuthPageNavigation } from "@/features/auth/components/auth-page-navigation"
import { PasswordInput } from "@/features/auth/components/password-input"

import { useRegisterMutation } from "../api/register.hooks"
import { RegisterSchema } from "../api/register.schema"

const inputClassName =
	"h-13 rounded-[10px] border-[var(--auth-border)] bg-[var(--auth-surface)] pr-4 pl-11 text-base text-[var(--auth-foreground)] shadow-none placeholder:text-[var(--auth-placeholder)] focus-visible:border-[var(--auth-focus)] focus-visible:ring-[var(--auth-focus)]/15 sm:text-[15px] dark:bg-[var(--auth-surface)] dark:disabled:bg-[var(--auth-surface-muted)]"
const iconClassName =
	"pointer-events-none absolute top-1/2 left-4 z-10 size-4 -translate-y-1/2 text-[var(--auth-muted)]"
const profileFields = [
	{
		name: "name",
		label: "Full name",
		type: "text",
		placeholder: "Enter your full name",
		icon: UserIcon,
	},
	{
		name: "email",
		label: "Email address",
		type: "email",
		placeholder: "you@company.com",
		icon: Mail01Icon,
	},
] as const

export function RegisterForm({ className, ...props }: React.ComponentProps<"div">) {
	const { mutateAsync: register, isPending, isError, error } = useRegisterMutation()
	const [isReady, setIsReady] = useState(false)
	useEffect(() => setIsReady(true), [])

	const form = useForm({
		defaultValues: { name: "", email: "", password: "" },
		validators: { onSubmit: RegisterSchema },
		onSubmit: async ({ value }) => {
			try {
				await register(value)
			} catch {
				// The mutation error is displayed in the form's alert.
			}
		},
	})

	return (
		<div className={cn("flex flex-col text-[var(--auth-foreground)]", className)} {...props}>
			<form
				className="w-full"
				onSubmit={event => {
					event.preventDefault()
					void form.handleSubmit()
				}}
			>
				<div className="mb-6">
					<div className="mb-3 inline-flex items-center gap-2 text-[10px] font-bold tracking-[0.2em] text-[var(--auth-badge-foreground)] uppercase">
						<span className="size-1.5 rounded-full bg-[var(--auth-badge-dot)]" />
						Get started
					</div>
					<h1 className="text-[clamp(2rem,3vw,2.5rem)] leading-[1.05] font-semibold tracking-[-0.05em] text-[var(--auth-foreground)]">
						Sign up for <span className="text-[var(--auth-title-accent)]">QAccounting</span>
					</h1>
					<p className="mt-3 text-[15px] leading-6 text-[var(--auth-muted)]">
						Bring your books and reports into one workspace.
					</p>
				</div>

				<AuthPageNavigation active="register" className="mb-5" />

				<FieldGroup className="w-full gap-4">
					{isError ? (
						<div
							role="alert"
							className="rounded-lg border border-[var(--auth-error-border)]/40 bg-[var(--auth-error-background)] p-3 text-xs text-[var(--auth-error-foreground)]"
						>
							{error instanceof Error ? error.message : "An unexpected error occurred"}
						</div>
					) : null}

					{profileFields.map(profile => (
						<form.Field
							key={profile.name}
							name={profile.name}
							children={field => {
								const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid
								return (
									<Field data-invalid={isInvalid}>
										<FieldLabel
											htmlFor={field.name}
											className="text-xs font-medium text-[var(--auth-label)]"
										>
											{profile.label}
										</FieldLabel>
										<div className="relative">
											<HugeiconsIcon
												icon={profile.icon}
												className={iconClassName}
												strokeWidth={2}
												aria-hidden="true"
											/>
											<Input
												id={field.name}
												name={field.name}
												type={profile.type}
												value={field.state.value}
												onBlur={field.handleBlur}
												onChange={event => field.handleChange(event.target.value)}
												aria-invalid={isInvalid}
												placeholder={profile.placeholder}
												autoComplete={profile.name}
												required
												disabled={!isReady || isPending}
												className={inputClassName}
											/>
										</div>
										{isInvalid ? <FieldError errors={field.state.meta.errors} /> : null}
									</Field>
								)
							}}
						/>
					))}

					<form.Field
						name="password"
						children={field => {
							const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid
							return (
								<Field data-invalid={isInvalid}>
									<FieldLabel
										htmlFor={field.name}
										className="text-xs font-medium text-[var(--auth-label)]"
									>
										Password
									</FieldLabel>
									<div className="relative">
										<HugeiconsIcon
											icon={LockIcon}
											className={iconClassName}
											strokeWidth={2}
											aria-hidden="true"
										/>
										<PasswordInput
											id={field.name}
											name={field.name}
											value={field.state.value}
											onBlur={field.handleBlur}
											onChange={event => field.handleChange(event.target.value)}
											aria-invalid={isInvalid}
											aria-describedby="register-password-hint"
											placeholder="Create a password"
											autoComplete="new-password"
											required
											disabled={!isReady || isPending}
											className={cn(inputClassName, "pr-10")}
										/>
									</div>
									<p
										id="register-password-hint"
										className="text-xs leading-5 text-[var(--auth-muted)]"
									>
										Use at least 8 characters.
									</p>
									{isInvalid ? <FieldError errors={field.state.meta.errors} /> : null}
								</Field>
							)
						}}
					/>

					<Field>
						<Button
							type="submit"
							disabled={!isReady || isPending}
							aria-busy={isPending}
							size="lg"
							className="h-13 w-full rounded-[10px] bg-[var(--auth-primary)] text-sm font-bold text-[var(--auth-primary-foreground)] shadow-[var(--auth-primary-shadow)] transition-transform hover:-translate-y-px hover:cursor-pointer hover:bg-[var(--auth-primary-hover)] motion-reduce:transform-none"
						>
							{isPending ? "Creating account..." : "Create account"}
						</Button>
						<div className="flex items-start justify-center gap-2 px-3 pt-2 text-center text-[11px] leading-5 text-[var(--auth-muted)]">
							<HugeiconsIcon
								icon={SecurityCheckIcon}
								className="mt-0.5 size-4 shrink-0 text-[var(--auth-primary-soft)]"
								strokeWidth={2}
								aria-hidden="true"
							/>
							<span>A simpler start to your accounting workspace.</span>
						</div>
					</Field>
				</FieldGroup>
			</form>
		</div>
	)
}
