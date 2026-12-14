"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { LockIcon, Mail01Icon, SecurityCheckIcon, UserIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useForm } from "@tanstack/react-form"

import { PASSWORD_REQUIREMENTS } from "@repo/contracts/password-policy"

import { Button } from "@/core/components/ui/button"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/core/components/ui/field"
import { Input } from "@/core/components/ui/input"
import { cn } from "@/core/lib/utils"
import styles from "@/features/auth/components/auth-page-shell.module.css"
import { PasswordInput } from "@/features/auth/components/password-input"

import { useRegisterMutation } from "../api/register.hooks"
import { RegisterSchema } from "../api/register.schema"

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

const passwordFields = [
	{
		name: "password",
		label: "Password",
		placeholder: "Create a password",
		showRequirements: true,
	},
	{
		name: "confirmPassword",
		label: "Confirm password",
		placeholder: "Re-enter your password",
		showRequirements: false,
	},
] as const

export function RegisterForm({
	className,
	googleSignIn,
	...props
}: React.ComponentProps<"div"> & { googleSignIn?: React.ReactNode }) {
	const { mutateAsync: register, isPending, isError, error } = useRegisterMutation()
	const [isReady, setIsReady] = useState(false)
	useEffect(() => setIsReady(true), [])

	const form = useForm({
		defaultValues: { name: "", email: "", password: "", confirmPassword: "" },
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
		<div
			className={cn(styles.form, "flex flex-col text-[var(--auth-foreground)]", className)}
			{...props}
		>
			<form
				className="w-full"
				onSubmit={event => {
					event.preventDefault()
					void form.handleSubmit()
				}}
			>
				<div className={styles.formHeader}>
					<h1>Create your account.</h1>
					<p>Create an account to start your e-invoicing application.</p>
				</div>

				<FieldGroup className="w-full gap-5">
					{isError ? (
						<div
							role="alert"
							className="rounded-xl border border-[var(--auth-error-border)] bg-[var(--auth-error-background)] p-3 text-xs text-[var(--auth-error-foreground)]"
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
									<Field data-invalid={isInvalid} className="gap-0">
										<FieldLabel htmlFor={field.name} className={cn(styles.fieldLabel, "mb-2")}>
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
												className={cn(styles.input, "pr-4 pl-11")}
											/>
										</div>
										{isInvalid ? (
											<FieldError className="mt-2" errors={field.state.meta.errors} />
										) : null}
									</Field>
								)
							}}
						/>
					))}

					{passwordFields.map(passwordField => (
						<form.Field
							key={passwordField.name}
							name={passwordField.name}
							children={field => {
								const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid
								return (
									<Field data-invalid={isInvalid} className="gap-0">
										<FieldLabel htmlFor={field.name} className={cn(styles.fieldLabel, "mb-2")}>
											{passwordField.label}
										</FieldLabel>
										<div className={cn(styles.passwordField, "relative")}>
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
												aria-describedby={
													passwordField.showRequirements ? "register-password-hint" : undefined
												}
												placeholder={passwordField.placeholder}
												autoComplete="new-password"
												required
												disabled={!isReady || isPending}
												className={cn(styles.input, "pr-12 pl-11")}
											/>
										</div>
										{passwordField.showRequirements ? (
											<p id="register-password-hint" className={cn(styles.passwordHint, "mt-2")}>
												{PASSWORD_REQUIREMENTS}
											</p>
										) : null}
										{isInvalid ? (
											<FieldError className="mt-2" errors={field.state.meta.errors} />
										) : null}
									</Field>
								)
							}}
						/>
					))}

					<Field>
						<Button
							type="submit"
							disabled={!isReady || isPending}
							aria-busy={isPending}
							size="lg"
							className={styles.submitButton}
						>
							{isPending ? "Creating account..." : "Create account"}
						</Button>
					</Field>
					{googleSignIn ? (
						<fieldset className="empty:hidden" disabled={!isReady || isPending}>
							{googleSignIn}
						</fieldset>
					) : null}
				</FieldGroup>

				<p className={styles.accountLink}>
					Already have an account? <Link href="/login">Sign in</Link>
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
		</div>
	)
}
