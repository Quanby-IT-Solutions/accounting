"use client"

import { useState } from "react"
import Image from "next/image"
import { useForm } from "@tanstack/react-form"
import { toast } from "sonner"

import { Button } from "@/core/components/ui/button"
import { Card, CardContent } from "@/core/components/ui/card"
import {
	Field,
	FieldError,
	FieldGroup,
	FieldLabel,
} from "@/core/components/ui/field"
import { Input } from "@/core/components/ui/input"
import { cn } from "@/core/lib/utils"
import { LottieCarousel } from "@/features/auth/components/lottie-carousel"
import { PasswordInput } from "@/features/auth/components/password-input"

import { useLoginMutation } from "../api/login.hooks"
import { LoginSchema } from "../api/login.schema"
import { ForgotPasswordModal } from "./forgot-password-modal"

export function LoginForm({ className, ...props }: React.ComponentProps<"div">) {
	const { mutateAsync: login, isPending, isError, error } = useLoginMutation()
	const [forgotPasswordOpen, setForgotPasswordOpen] = useState(false)

	async function quickLogin(email: string) {
		try {
			await login({ email, password: "password123" })
		} catch {
			toast.error("Quick login failed. Check seed data or password.")
		}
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
			<Card className="overflow-hidden border-border/70 bg-card/65 p-0 shadow-2xl backdrop-blur-2xl">
				<CardContent className="grid p-0 lg:grid-cols-[1.08fr_0.92fr]">
						<form
							className="flex items-center p-8 md:p-12"
							onSubmit={e => {
								e.preventDefault()
								form.handleSubmit()
							}}
						>
								<FieldGroup className="w-full space-y-6">
									<div className="mb-2 flex flex-col items-start gap-3 text-left">
										<div className="self-center rounded-xl border border-white/20 bg-white/10 p-3 shadow-xl backdrop-blur-xl">
											<Image src="/pcic.png" alt="Pcic" width={44} height={44} />
										</div>
											<div className="w-full text-center">
												<div className="text-primary/90 text-sm italic font-medium">
													Sign in to continue to your PCIC workspace.
												</div>
											</div>
									</div>

								{isError && (
									<div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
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
													className="h-9"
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
																className="text-card-foreground ml-auto h-auto"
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
														className="h-9"
													/>
													{isInvalid && <FieldError errors={field.state.meta.errors} />}
												</Field>
											)
										}}
									/>

									<Field>
										<Button type="submit" disabled={isPending} size="lg" className=" hover:cursor-pointer">
											{isPending ? "Signing in..." : "Login"}
										</Button>
									</Field>
									<Field>
										<div className="space-y-2">
											<p className="text-xs text-muted-foreground">Quick login (seed accounts)</p>
											<div className="grid grid-cols-2 gap-2">
												<Button type="button" variant="outline" disabled={isPending} onClick={() => void quickLogin("cabais1212@gmail.com")}>
													Superadmin
												</Button>
												<Button type="button" variant="outline" disabled={isPending} onClick={() => void quickLogin("seed.enduser@gmail.com")}>
													Enduser
												</Button>
												<Button type="button" variant="outline" disabled={isPending} onClick={() => void quickLogin("cabais619@gmail.com")}>
													Inspection
												</Button>
												<Button type="button" variant="outline" disabled={isPending} onClick={() => void quickLogin("seed.supply@gmail.com")}>
													Supply
												</Button>
											</div>
										</div>
									</Field>
								</>
							</FieldGroup>
						</form>

						<div className="relative hidden overflow-hidden border-l border-l-white/10 bg-black/10 lg:block">
							<div className="absolute inset-0 bg-gradient-to-br from-orange-500/15 via-transparent to-cyan-500/15" />
							<div className="absolute inset-x-12 top-10 h-32 rounded-full bg-orange-400/15 blur-3xl" />
							<div className="absolute inset-x-12 bottom-10 h-28 rounded-full bg-cyan-300/10 blur-3xl" />
							<LottieCarousel />
						</div>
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
