"use client"

import { useState } from "react"
import Image from "next/image"
import type { Route } from "next"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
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
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/core/components/ui/input-otp"
import { cn } from "@/core/lib/utils"
import { sessionKeys } from "@/features/auth/api/session.hooks"
import { LottieCarousel } from "@/features/auth/components/lottie-carousel"
import { PasswordInput } from "@/features/auth/components/password-input"
import { authClient } from "@/services/better-auth/auth-client"

import { useLoginMutation } from "../api/login.hooks"
import { LoginSchema } from "../api/login.schema"
import { ForgotPasswordModal } from "./forgot-password-modal"

export function LoginForm({ className, ...props }: React.ComponentProps<"div">) {
	const router = useRouter()
	const queryClient = useQueryClient()
	const { mutateAsync: login, isPending, isError, error } = useLoginMutation()
	const [forgotPasswordOpen, setForgotPasswordOpen] = useState(false)
	const [twoFactorRequired, setTwoFactorRequired] = useState(false)
	const [twoFactorCode, setTwoFactorCode] = useState("")
	const [isVerifyingTwoFactor, setIsVerifyingTwoFactor] = useState(false)
	const [isSendingTwoFactorCode, setIsSendingTwoFactorCode] = useState(false)

	const redirectAfterLogin = (role?: string | null) => {
		if (role === "enduser") {
			router.push("/enduser/ppmp" as Route)
		} else if (role === "supply") {
			router.push("/supply/purchase-order" as Route)
		} else if (role === "inspection") {
			router.push("/inspection/purchase-order" as Route)
		} else if (role === "superadmin") {
			router.push("/superadmin/dashboard" as Route)
		} else {
			router.push("/dashboard" as Route)
		}
		router.refresh()
	}

	const sendTwoFactorCode = async () => {
		setIsSendingTwoFactorCode(true)
		try {
			await authClient.twoFactor.sendOtp()
			toast.success("Verification code sent to your email")
		} catch {
			toast.error("Failed to send verification code")
		} finally {
			setIsSendingTwoFactorCode(false)
		}
	}

	const verifyTwoFactorCode = async () => {
		if (twoFactorCode.length !== 6) {
			toast.error("Enter the 6-digit verification code")
			return
		}

		setIsVerifyingTwoFactor(true)
		try {
			const result = await authClient.twoFactor.verifyOtp({
				code: twoFactorCode,
			})
			if (result.error) {
				throw new Error(result.error.message || "Invalid verification code")
			}

			await queryClient.invalidateQueries({ queryKey: sessionKeys.all })
			const role = (result.data?.user as any)?.role as string | undefined
			redirectAfterLogin(role)
		} catch (verifyError) {
			toast.error(verifyError instanceof Error ? verifyError.message : "Failed to verify code")
		} finally {
			setIsVerifyingTwoFactor(false)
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
			const result = await login(value)
			const data = result?.data as Record<string, unknown> | undefined
			if (data?.twoFactorRedirect === true) {
				setTwoFactorRequired(true)
				setTwoFactorCode("")
				await sendTwoFactorCode()
			}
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
													Sign in to continue to your PCIC PSMS workspace.
												</div>
											</div>
									</div>

								{isError && (
									<div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
										{error instanceof Error ? error.message : "An unexpected error occurred"}
									</div>
								)}

							{!twoFactorRequired && (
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
							)}

							{!twoFactorRequired ? (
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
								</>
							) : (
								<>
									<Field>
										<div className="space-y-2">
											<p className="text-sm">
												Hi <span className="font-semibold">{form.state.values.email}</span>, a code was sent to your email.
											</p>
												<div className="flex flex-col items-center justify-center w-full gap-y-4 p-6">
													<FieldLabel htmlFor="two-factor-code">Verification Code</FieldLabel>
											<InputOTP
												id="two-factor-code"
												maxLength={6}
												value={twoFactorCode}
												onChange={setTwoFactorCode}
												disabled={isVerifyingTwoFactor || isSendingTwoFactorCode}
											>
												<InputOTPGroup>
													<InputOTPSlot index={0} />
													<InputOTPSlot index={1} />
													<InputOTPSlot index={2} />
													<InputOTPSlot index={3} />
													<InputOTPSlot index={4} />
													<InputOTPSlot index={5} />
												</InputOTPGroup>
											</InputOTP>
				
											</div>
											
											<p className="text-muted-foreground text-xs">
												You are almost in. Enter the 6-digit code sent to your email to continue login.
											</p>
										</div>
									</Field>
									<Field>
										<div className="flex flex-wrap gap-2">
											<Button
												type="button"
												size="lg"
												onClick={verifyTwoFactorCode}
												disabled={isVerifyingTwoFactor || twoFactorCode.length !== 6}
											>
												{isVerifyingTwoFactor ? "Verifying..." : "Verify Code"}
											</Button>
											<Button
												type="button"
												size="lg"
												variant="outline"
												onClick={sendTwoFactorCode}
												disabled={isSendingTwoFactorCode}
											>
												{isSendingTwoFactorCode ? "Sending..." : "Resend Code"}
											</Button>
										</div>
									</Field>
								</>
							)}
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
