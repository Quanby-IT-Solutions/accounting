"use client"

import Image from "next/image"
import { useMutation, useQuery } from "@tanstack/react-query"
import { z } from "zod/v4"

import { Button } from "@/core/components/ui/button"
import { safeReturnPath } from "@/core/lib/return-path"
import { authClient } from "@/services/better-auth/auth-client"

const AuthProvidersSchema = z.object({ google: z.boolean() })
const googleSignInError = "Google sign-in couldn’t finish. Try again or use your email."
// Fixed text per server code; a value from the URL is never shown.
const googleRefusals = new Map([
	[
		"account_locked",
		"Your account is locked after too many wrong passwords. Ask your administrator to unlock it.",
	],
	["account_suspended", "Your account is suspended. Ask your administrator for access."],
	[
		"two_factor_required",
		"Your account uses two-factor sign-in. Sign in with your email and password.",
	],
])

export function GoogleSignInButton({
	returnTo,
	disabled = false,
	callbackFailed = false,
	callbackError,
}: {
	returnTo?: string
	disabled?: boolean
	callbackFailed?: boolean
	callbackError?: string
}) {
	const providers = useQuery({
		queryKey: ["auth", "providers"],
		queryFn: async ({ signal }) => {
			const response = await fetch("/api/v1/auth/providers", { signal })
			if (!response.ok) return null
			const result = AuthProvidersSchema.safeParse(await response.json())
			return result.success ? result.data : null
		},
		staleTime: 30_000,
		retry: false,
	})
	const google = useMutation({
		mutationFn: async () => {
			const origin = window.location.origin
			const callbackPath = safeReturnPath(returnTo)
			const errorCallbackURL = new URL("/login?google=failed", origin)
			if (returnTo !== undefined && callbackPath !== "/dashboard") {
				errorCallbackURL.searchParams.set("redirect", callbackPath)
			}
			const result = await authClient.signIn.social({
				provider: "google",
				callbackURL: new URL(callbackPath, origin).href,
				newUserCallbackURL: new URL("/onboarding", origin).href,
				errorCallbackURL: errorCallbackURL.href,
			})
			if (result.error || !result.data?.redirect || !result.data.url) {
				throw new Error(googleSignInError)
			}
		},
		retry: false,
		meta: { toast: { silent: true } },
	})
	const enabled = providers.data?.google === true
	const busy = google.isPending || google.isSuccess
	const showError = google.isError || (callbackFailed && !busy)

	if (!enabled && !showError) return null

	return (
		<div className="grid gap-2">
			{enabled ? (
				<Button
					type="button"
					variant="outline"
					size="lg"
					disabled={disabled || busy}
					aria-busy={busy}
					onClick={() => google.mutate()}
					className="h-12 w-full gap-2.5 rounded-[var(--radius-control)] border-[#747775] bg-white text-sm font-medium text-[#1f1f1f] hover:bg-[#f2f2f2] hover:text-[#1f1f1f] dark:border-[#8e918f] dark:bg-[#131314] dark:text-[#e3e3e3] dark:hover:bg-[#262629]"
				>
					<Image
						src="/brand/google-g.png"
						alt=""
						width={18}
						height={18}
						className="object-contain"
					/>
					{busy ? "Opening Google…" : "Continue with Google"}
				</Button>
			) : null}
			{showError ? (
				<p
					role="alert"
					className="rounded-xl border border-[var(--auth-error-border)] bg-[var(--auth-error-background)] p-3 text-xs text-[var(--auth-error-foreground)]"
				>
					{(!google.isError && googleRefusals.get(callbackError ?? "")) || googleSignInError}
				</p>
			) : null}
		</div>
	)
}
