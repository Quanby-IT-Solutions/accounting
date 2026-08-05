import Image from "next/image"
import { redirect } from "next/navigation"
import {
	BookOpen01Icon,
	CheckmarkCircle02Icon,
	FileValidationIcon,
	SecurityCheckIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { getSession } from "@/services/better-auth/auth-server"
import { LoginForm } from "@/features/auth/login/components/login-form"

const ledgerRows = [
	["May 31, 2026", "JV-2026-1248", "101-000", "Cash in Bank"],
	["May 31, 2026", "JV-2026-1247", "110-000", "Accounts Receivable"],
	["May 31, 2026", "JV-2026-1246", "400-000", "Sales Revenue"],
	["May 30, 2026", "JV-2026-1245", "510-000", "Cost of Sales"],
	["May 30, 2026", "JV-2026-1244", "201-000", "Accounts Payable"],
] as const

const proofPoints = [
	{ label: "Balanced books", icon: BookOpen01Icon },
	{ label: "Traceable records", icon: SecurityCheckIcon },
	{ label: "Filing-ready", icon: FileValidationIcon },
] as const

export default async function LoginPage() {
	const session = await getSession()
	const isLoggedIn = !!session

	if (isLoggedIn) redirect("/dashboard")

	return (
		<div className="min-h-svh bg-[var(--auth-command-background)] lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(440px,38vw)]">
			<section className="relative hidden min-h-svh overflow-hidden px-[clamp(2.5rem,4.5vw,5.5rem)] py-10 text-white lg:flex lg:flex-col">
				<Image
					src="/auth-command-grid.png"
					alt=""
					fill
					sizes="62vw"
					className="pointer-events-none object-cover object-center opacity-80"
					priority
					aria-hidden="true"
				/>
				<div
					className="auth-command-shade pointer-events-none absolute inset-0"
					aria-hidden="true"
				/>

				<div className="relative z-20 flex items-center gap-3">
					<Image
						src="/QAS.jpeg"
						alt="Quanby Solutions accounting logo"
						width={58}
						height={58}
						className="rounded-full border border-white/25 bg-white object-contain p-1 shadow-[0_10px_28px_rgba(0,0,0,0.22)]"
						priority
					/>
					<div>
						<p className="text-[9px] font-semibold tracking-[0.24em] text-white/70 uppercase">
							Quanby Solutions, Inc.
						</p>
						<p className="text-[1.65rem] leading-none font-black tracking-[-0.04em]">QAcctg</p>
					</div>
				</div>

				<LoginWorkspacePreview />

				<div className="relative z-20 mt-auto mb-auto max-w-[660px] py-16">
					<h1 className="max-w-[580px] text-[clamp(3rem,4.2vw,4.3rem)] leading-[0.96] font-semibold tracking-[-0.058em]">
						Control the close.
						<br />
						Stay BIR-ready<span className="text-[var(--auth-title-accent)]">.</span>
					</h1>
					<p className="mt-7 max-w-[520px] text-[clamp(1rem,1.35vw,1.16rem)] leading-8 text-white/70">
						One command center for your journals, reports, and BIR compliance—accurate, audit-ready,
						every closing.
					</p>
					<div className="mt-8 flex items-center gap-3 text-sm font-medium text-[var(--auth-success)]">
						<HugeiconsIcon icon={SecurityCheckIcon} className="size-5" strokeWidth={2} />
						<span>Built for Philippine finance teams.</span>
					</div>
				</div>

				<div className="relative z-20">
					<div className="grid max-w-[720px] grid-cols-3 divide-x divide-white/20 rounded-xl border border-white/20 bg-[var(--auth-command-strip)] px-2 py-4 backdrop-blur-md">
						{proofPoints.map(point => (
							<div
								key={point.label}
								className="flex items-center justify-center gap-2 px-3 text-center text-sm font-medium text-white/88"
							>
								<HugeiconsIcon
									icon={point.icon}
									className="size-4 shrink-0 text-[var(--auth-success)]"
									strokeWidth={2}
								/>
								<span>{point.label}</span>
							</div>
						))}
					</div>
					<p className="mt-7 text-xs text-white/48">© 2026 Quanby Solutions, Inc.</p>
				</div>
			</section>

			<main className="relative flex min-h-svh items-center bg-[var(--auth-surface)] px-5 py-8 sm:px-10 lg:rounded-l-[20px] lg:px-[clamp(3rem,5vw,6rem)] lg:shadow-[-32px_0_80px_rgba(0,12,31,0.26)]">
				<div className="mx-auto w-full max-w-[500px]">
					<div className="mb-10 flex items-center gap-3 lg:hidden">
						<Image
							src="/QAS.jpeg"
							alt="Quanby Solutions accounting logo"
							width={48}
							height={48}
							className="rounded-full border border-[var(--auth-border)] bg-white object-contain p-1"
							priority
						/>
						<div>
							<p className="text-[8px] font-semibold tracking-[0.22em] text-[var(--auth-muted)] uppercase">
								Quanby Solutions, Inc.
							</p>
							<p className="text-xl leading-none font-black tracking-[-0.04em] text-[var(--auth-foreground)]">
								QAcctg
							</p>
						</div>
					</div>
					<LoginForm className="w-full" />
				</div>
			</main>
		</div>
	)
}

function LoginWorkspacePreview() {
	return (
		<div
			className="pointer-events-none absolute top-[10%] right-[2%] z-10 w-[56%] max-w-[700px] rotate-[-0.5deg] overflow-hidden rounded-2xl border border-white/10 bg-[var(--auth-command-preview)] text-[10px] text-white/42 opacity-60 shadow-[0_40px_100px_rgba(0,0,0,0.28)] xl:text-xs"
			aria-hidden="true"
		>
			<div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
				<div className="flex items-center gap-2 font-semibold text-white/60">
					<span className="grid size-6 place-items-center rounded-md bg-white/8">
						<HugeiconsIcon icon={BookOpen01Icon} className="size-3.5" strokeWidth={2} />
					</span>
					General Ledger
				</div>
				<span>Period: May 1–31, 2026</span>
			</div>
			<div className="p-5">
				<div className="mb-4 flex items-end justify-between">
					<div>
						<p className="text-[9px] tracking-[0.16em] text-white/28 uppercase">Workspace</p>
						<p className="mt-1 text-sm font-semibold text-white/55">1,248 transactions</p>
					</div>
					<span className="rounded-md border border-white/10 px-3 py-1.5">All accounts</span>
				</div>
				<table className="w-full border-collapse text-left">
					<thead>
						<tr className="border-y border-white/10 text-[9px] tracking-[0.1em] text-white/28 uppercase">
							<th className="py-2 font-medium">Date</th>
							<th className="py-2 font-medium">Journal No.</th>
							<th className="py-2 font-medium">Account</th>
							<th className="py-2 font-medium">Account name</th>
						</tr>
					</thead>
					<tbody>
						{ledgerRows.map(row => (
							<tr key={row[1]} className="border-b border-white/8">
								{row.map(cell => (
									<td key={cell} className="py-2.5 pr-3">
										{cell}
									</td>
								))}
							</tr>
						))}
					</tbody>
				</table>

				<div className="mt-5 rounded-xl border border-white/10 bg-white/[0.025] p-4">
					<div className="mb-3 flex items-center justify-between">
						<p className="font-semibold text-white/58">Filing readiness</p>
						<span>May 2026</span>
					</div>
					{["Books of Accounts", "BIR Reports", "Attachments"].map(item => (
						<div
							key={item}
							className="flex items-center justify-between border-t border-white/8 py-2"
						>
							<span>{item}</span>
							<span className="flex items-center gap-1.5 text-emerald-300/55">
								<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-3" strokeWidth={2} />
								Complete
							</span>
						</div>
					))}
				</div>
			</div>
		</div>
	)
}
