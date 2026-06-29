"use client"

import Lottie from "lottie-react"

import ledgerAnimation from "@/public/animations/accounting-login-ledger.json"
import orbitAnimation from "@/public/animations/accounting-login-orbit.json"

const workCards = [
	{
		title: "Daily close",
		subtitle: "Cash count and X/Z readings",
		meta: "5 min",
		className: "top-[16%] left-[10%] -rotate-8",
	},
	{
		title: "Post invoice",
		subtitle: "Sales invoice and ledger entry",
		meta: "Ready",
		className: "top-[30%] right-[8%] rotate-6",
	},
	{
		title: "Review reports",
		subtitle: "GL, statements, BIR templates",
		meta: "3 open",
		className: "bottom-[19%] left-[19%] rotate-5",
	},
]

export function LoginVisualPanel() {
	return (
		<section className="bg-primary relative hidden min-h-[520px] overflow-hidden lg:block">
			<div className="absolute inset-0 [background-image:radial-gradient(var(--primary-foreground)_1.2px,transparent_1.2px)] [background-size:16px_16px] opacity-20" />
			<Lottie
				animationData={orbitAnimation}
				loop
				aria-hidden="true"
				className="pointer-events-none absolute top-10 right-14 size-28 opacity-35"
			/>
			<div className="relative z-10 flex h-full min-h-[520px] items-center justify-center p-10">
				<div className="relative h-[390px] w-full max-w-[400px]">
					<div className="border-primary-foreground/20 bg-primary-foreground/10 absolute inset-x-0 top-[28%] mx-auto h-56 w-56 rotate-12 rounded-[2rem] border-2 shadow-2xl backdrop-blur" />
					<Lottie
						animationData={ledgerAnimation}
						loop
						className="absolute top-[18%] left-1/2 z-10 h-64 w-80 -translate-x-1/2"
					/>
					{workCards.map(card => (
						<div
							key={card.title}
							className={`bg-card text-card-foreground border-foreground absolute z-20 w-52 rounded-2xl border-[3px] p-4 shadow-2xl ${card.className}`}
						>
							<div className="flex items-start justify-between gap-3">
								<div>
									<p className="text-primary text-[11px] font-semibold tracking-wide uppercase">
										{card.title}
									</p>
									<p className="mt-1 text-sm leading-tight font-bold">{card.subtitle}</p>
								</div>
								<span className="bg-muted rounded-full px-2 py-1 text-[10px] font-semibold">
									{card.meta}
								</span>
							</div>
							<div className="bg-muted mt-4 h-2 rounded-full">
								<div className="bg-primary h-full w-2/3 rounded-full" />
							</div>
						</div>
					))}
				</div>
			</div>
			<div className="bg-card text-card-foreground absolute right-5 bottom-5 z-20 flex items-center gap-2 rounded-full px-4 py-3 text-xs font-semibold shadow-xl">
				<span className="size-2 rounded-full bg-emerald-500" />
				Secure accounting workspace
			</div>
		</section>
	)
}
