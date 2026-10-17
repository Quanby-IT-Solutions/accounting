import Image from "next/image"
import { redirect } from "next/navigation"

import { getSession } from "@/services/better-auth/auth-server"
import { LoginForm } from "@/features/auth/login/components/login-form"

export default async function LoginPage() {
	if (await getSession()) redirect("/dashboard")

	return (
		<div className="flex min-h-svh flex-col bg-[var(--auth-background)] text-[var(--auth-foreground)]">
			<header className="mx-auto flex w-full max-w-[1440px] items-center justify-between px-6 py-6 sm:px-10 lg:px-14">
				<div className="flex items-center gap-3">
					<Image
						src="/QAS.jpeg"
						alt="Quanby Solutions"
						width={46}
						height={46}
						className="rounded-full border border-[var(--auth-border)] bg-[var(--auth-surface)] p-1"
						priority
					/>
					<div>
						<p className="text-xl font-bold tracking-tight">
							QAcctg<span className="text-[var(--brand-red)]">.</span>
						</p>
						<p className="text-[10px] font-medium tracking-[0.12em] text-[var(--auth-muted)] uppercase">
							Quanby Solutions, Inc.
						</p>
					</div>
				</div>
				<p className="hidden items-center gap-2 text-xs text-[var(--auth-muted)] sm:flex">
					<span className="size-1.5 rounded-full bg-[var(--brand-gold)]" /> Built for Philippine
					businesses
				</p>
			</header>

			<main className="mx-auto flex w-full max-w-[1440px] flex-1 items-center justify-center px-6 py-6 sm:px-10 lg:px-14">
				<section
					aria-label="Sign in"
					className="mx-auto w-full max-w-[480px] rounded-2xl border border-[var(--auth-border)] bg-[var(--auth-surface)] p-6 shadow-[0_16px_48px_-24px_rgba(32,72,136,0.18)] sm:p-9 lg:p-10"
				>
					<LoginForm />
				</section>
			</main>
			<footer className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-3 px-6 py-5 text-[11px] text-[var(--auth-muted)] sm:px-10 lg:px-14">
				<p>© {new Date().getFullYear()} Quanby Solutions, Inc.</p>
				<p>Accounting, with everything in place.</p>
			</footer>
		</div>
	)
}
