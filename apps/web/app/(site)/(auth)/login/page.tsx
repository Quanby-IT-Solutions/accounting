import Image from "next/image"
import { redirect } from "next/navigation"
import { CheckmarkCircle02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { getSession } from "@/services/better-auth/auth-server"
import { LoginForm } from "@/features/auth/login/components/login-form"

export default async function LoginPage() {
	const session = await getSession()
	const isLoggedIn = !!session

	if (isLoggedIn) redirect("/dashboard")

	return (
		<div className="grid min-h-svh grid-cols-1 lg:grid-cols-[minmax(320px,32vw)_1fr]">
			<aside className="text-primary-foreground relative hidden overflow-hidden bg-[var(--auth-rail)] px-8 py-10 lg:flex lg:flex-col lg:px-14 xl:px-16">
				<div className="pointer-events-none absolute inset-0 [background-image:radial-gradient(var(--auth-dot)_1px,transparent_1px)] [background-size:18px_18px] opacity-20" />
				<div className="relative flex items-center gap-3">
					<Image
						src="/QAS.jpeg"
						alt="QAS accounting logo"
						width={54}
						height={54}
						className="rounded-full bg-[var(--auth-foreground)] object-contain p-1"
						priority
					/>
					<div>
						<p className="text-[9px] font-semibold tracking-[0.24em] text-[var(--auth-rail-muted)] uppercase">
							Quanby Solutions, Inc.
						</p>
						<p className="text-primary-foreground text-2xl leading-none font-black tracking-[-0.04em]">
							QAcctg
						</p>
					</div>
				</div>

				<div className="relative mt-auto mb-auto max-w-[520px] py-16">
					<p className="mb-5 text-xs font-semibold tracking-[0.2em] text-[var(--auth-rail-muted)] uppercase">
						Finance, simplified
					</p>
					<h2 className="max-w-[560px] text-[clamp(2.6rem,4vw,4.35rem)] leading-[0.98] font-semibold tracking-[-0.055em]">
						Accounting made clear, secure, and trusted.
					</h2>
					<p className="mt-7 max-w-[520px] text-base leading-7 text-[var(--auth-rail-muted)] xl:text-lg">
						One workspace for your journals, source documents, tax-ready reports, and daily
						controls.
					</p>

					<div className="mt-12 grid max-w-[560px] grid-cols-1 gap-3 sm:grid-cols-2">
						{[
							"Books that stay balanced",
							"Audit-ready records",
							"Secure document workflows",
							"BIR-ready reporting",
						].map(feature => (
							<div
								key={feature}
								className="flex min-h-16 items-center gap-3 rounded-xl border border-[var(--auth-rail-border)] bg-[var(--auth-rail-card)] px-4 py-3 text-sm leading-5 text-[var(--auth-rail-foreground-soft)] backdrop-blur-sm"
							>
								<HugeiconsIcon
									icon={CheckmarkCircle02Icon}
									className="size-4 shrink-0 text-[var(--auth-success)]"
									strokeWidth={2.25}
								/>
								<span>{feature}</span>
							</div>
						))}
					</div>
				</div>

				<p className="relative text-xs text-[var(--auth-rail-muted)]">
					© 2026 Quanby Solutions, Inc.
				</p>
			</aside>

			<main className="relative flex min-h-svh items-center justify-center overflow-hidden bg-[var(--auth-background)] px-5 py-10 sm:px-8 lg:px-12">
				<div className="pointer-events-none absolute -top-40 right-0 size-[34rem] rounded-full bg-[var(--auth-glow)] blur-3xl" />
				<div className="pointer-events-none absolute right-[-12rem] bottom-[-14rem] size-[36rem] rounded-full bg-[var(--auth-glow-subtle)] blur-3xl" />
				<div className="relative z-10 w-full max-w-[480px]">
					<LoginForm className="w-full" />
				</div>
			</main>
		</div>
	)
}
