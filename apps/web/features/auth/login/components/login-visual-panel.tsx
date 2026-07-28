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
		<section className="relative hidden min-h-[520px] overflow-hidden bg-[radial-gradient(circle_at_78%_20%,rgba(255,192,56,0.38),transparent_30%),linear-gradient(145deg,#204888_0%,#163361_58%,#d72f35_145%)] lg:block">
			<div className="absolute inset-0 [background-image:radial-gradient(rgba(255,255,255,0.62)_1.2px,transparent_1.2px)] [background-size:16px_16px] opacity-20" />
			<Lottie
				animationData={orbitAnimation}
				loop
				aria-hidden="true"
				className="pointer-events-none absolute top-10 right-14 size-28 opacity-45"
			/>
			<div className="relative z-10 flex h-full min-h-[520px] items-center justify-center p-10">
				<div className="relative h-[390px] w-full max-w-[400px]">
					<div className="absolute inset-x-0 top-[28%] mx-auto h-56 w-56 rotate-12 rounded-[2rem] border-2 border-white/20 bg-white/10 shadow-2xl shadow-[#ff4040]/20 backdrop-blur" />
					<Lottie
						animationData={ledgerAnimation}
						loop
						className="absolute top-[18%] left-1/2 z-10 h-64 w-80 -translate-x-1/2"
					/>
					{workCards.map(card => (
						<div
							key={card.title}
							className={`absolute z-20 w-52 rounded-2xl border-[3px] border-[#204888] bg-white p-4 text-[#15294a] shadow-2xl shadow-[#204888]/30 ${card.className}`}
						>
							<div className="flex items-start justify-between gap-3">
								<div>
									<p className="text-[11px] font-semibold tracking-wide text-[#204888] uppercase">
										{card.title}
									</p>
									<p className="mt-1 text-sm leading-tight font-bold">{card.subtitle}</p>
								</div>
								<span className="rounded-full bg-[#ffc038]/25 px-2 py-1 text-[10px] font-semibold text-[#6b4700]">
									{card.meta}
								</span>
							</div>
							<div className="mt-4 h-2 rounded-full bg-[#204888]/10">
								<div className="h-full w-2/3 rounded-full bg-[#ff4040]" />
							</div>
						</div>
					))}
				</div>
			</div>
			<div className="absolute right-5 bottom-5 z-20 flex items-center gap-2 rounded-full bg-white px-4 py-3 text-xs font-semibold text-[#204888] shadow-xl">
				<span className="size-2 rounded-full bg-[#ff4040]" />
				Secure accounting workspace
			</div>
		</section>
	)
}
