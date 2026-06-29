"use client"

import { useState } from "react"
import Image from "next/image"
import { useForm } from "@tanstack/react-form"

import { Button } from "@/core/components/ui/button"
import { Card, CardContent } from "@/core/components/ui/card"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/core/components/ui/field"
import { Input } from "@/core/components/ui/input"
import { cn } from "@/core/lib/utils"
import { PasswordInput } from "@/features/auth/components/password-input"

import { useLoginMutation } from "../api/login.hooks"
import { LoginSchema } from "../api/login.schema"
import { ForgotPasswordModal } from "./forgot-password-modal"

const QUICK_LOGIN_ACCOUNTS = [
	{
		label: "Super Administrator",
		name: "Quanby Admin",
		email: "admin@quanby.com",
	},
]

export function LoginForm({ className, ...props }: React.ComponentProps<"div">) {
	const { mutateAsync: login, isPending, isError, error } = useLoginMutation()
	const [forgotPasswordOpen, setForgotPasswordOpen] = useState(false)

	async function quickLogin(email: string) {
		try {
			await login({ email, password: "password123" })
		} catch {}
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
			await login(value)
		},
	})

	return (
		<div className={cn("flex flex-col gap-6", className)} {...props}>
			<Card className="border-border/70 bg-card/85 overflow-hidden rounded-3xl p-0 shadow-2xl shadow-slate-900/10 backdrop-blur-2xl">
				<CardContent className="p-0">
					<form
						className="flex items-center p-7 sm:p-9"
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
						<FieldGroup className="w-full space-y-5">
							<div className="mb-1 flex flex-col items-center gap-4 text-center">
								<div className="border-border/70 bg-background rounded-2xl border p-3 shadow-sm">
									<Image src="/quanby.png" alt="Quanby" width={48} height={48} priority />
								</div>
								<div className="space-y-1">
									<h1 className="text-foreground text-2xl font-semibold tracking-normal">
										Welcome back
									</h1>
									<p className="text-primary/90 text-sm font-medium">
										Quanby POS + Accounting v1.0.0
									</p>
									<p className="text-muted-foreground text-xs">
										Online/offline status is shown per POS terminal.
									</p>
								</div>
							</div>

							{isError && (
								<div className="border-destructive/30 bg-destructive/10 text-destructive rounded-lg border p-3 text-sm">
									{error instanceof Error ? error.message : "An unexpected error occurred"}
								</div>
							)}

							<form.Field
								name="email"
								children={field => {
									const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid
									return (
										<Field data-invalid={isInvalid}>
											<FieldLabel htmlFor={field.name}>Email Address</FieldLabel>
											<Input
												id={field.name}
												name={field.name}
												type="email"
												value={field.state.value}
												onBlur={field.handleBlur}
												onChange={e => field.handleChange(e.target.value)}
												aria-invalid={isInvalid}
												placeholder="name@company.com"
												autoComplete="email"
												required
												disabled={isPending}
												className="bg-background h-11 rounded-xl"
											/>
											{isInvalid && <FieldError errors={field.state.meta.errors} />}
										</Field>
									)
								}}
							/>
							<>
								<form.Field
									name="password"
									children={field => {
										const isInvalid = field.state.meta.isTouched && !field.state.meta.isValid
										return (
											<Field data-invalid={isInvalid}>
												<div className="flex items-center">
													<FieldLabel htmlFor={field.name}>Password</FieldLabel>
													<Button
														type="button"
														size="sm"
														variant="link"
														onClick={() => setForgotPasswordOpen(true)}
														className="text-muted-foreground hover:text-foreground ml-auto h-auto px-0"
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
													className="bg-background h-11 rounded-xl"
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
										className="h-11 w-full rounded-full font-medium hover:cursor-pointer"
									>
										{isPending ? "Signing in..." : "Login"}
									</Button>
									<p className="text-muted-foreground mt-3 text-center text-xs">
										Shortcut: <kbd className="rounded border px-1">Ctrl</kbd> +{" "}
										<kbd className="rounded border px-1">Enter</kbd> (or{" "}
										<kbd className="rounded border px-1">⌘</kbd> +{" "}
										<kbd className="rounded border px-1">Enter</kbd> on Mac)
									</p>
								</Field>
								<Field>
									<div className="space-y-2">
										<p className="text-muted-foreground text-xs">Quick login (seeded users)</p>
										<div className="grid gap-2">
											{QUICK_LOGIN_ACCOUNTS.map(account => (
												<Button
													key={account.email}
													type="button"
													variant="outline"
													disabled={isPending}
													onClick={() => void quickLogin(account.email)}
													className="border-border/80 bg-background hover:bg-muted/60 h-auto rounded-2xl px-4 py-3 text-left"
												>
													<span className="flex w-full items-center justify-between gap-3">
														<span className="font-medium">{account.label}</span>
														<span className="text-muted-foreground text-[11px] font-normal">
															{account.name}
														</span>
													</span>
												</Button>
											))}
										</div>
									</div>
								</Field>
							</>
						</FieldGroup>
					</form>
				</CardContent>
			</Card>
			<ForgotPasswordModal
				open={forgotPasswordOpen}
				onOpenChange={setForgotPasswordOpen}
				defaultEmail={form.state.values.email}
			/>
		</div>
	)
}
