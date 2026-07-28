"use client"

import Image from "next/image"
import Link from "next/link"

export function Footer() {
	const scrollTo = (id: string) => {
		if (typeof window !== "undefined") {
			document.getElementById(id)?.scrollIntoView({ behavior: "smooth" })
		}
	}

	return (
		<footer className="bg-foreground text-background/80">
			<div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
				<div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
					{/* Brand */}
					<div className="sm:col-span-2 lg:col-span-1">
						<div className="mb-4 flex items-center gap-3">
							<div className="relative h-8 w-8 shrink-0">
								<Image
									src="/QAS.jpeg"
									alt="QAS accounting logo"
									fill
									className="rounded-lg bg-white object-contain ring-1 ring-white/20"
								/>
							</div>
							<div className="flex flex-col leading-tight">
								<span className="text-background text-sm font-bold tracking-tight">QAcctg</span>
								<span className="text-background/50 text-[10px] tracking-wide">
									POS + Accounting
								</span>
							</div>
						</div>
						<p className="text-background/60 text-sm leading-relaxed">
							BIR-compliant POS and accounting management for Philippine businesses.
						</p>
					</div>

					<div>
						<h4 className="text-background mb-4 text-sm font-semibold tracking-wider uppercase">
							Quick Links
						</h4>
						<ul className="space-y-2 text-sm">
							<li>
								<button
									onClick={() => scrollTo("features")}
									className="hover:text-primary transition-colors"
								>
									Features
								</button>
							</li>
							<li>
								<button
									onClick={() => scrollTo("reports")}
									className="hover:text-primary transition-colors"
								>
									Reports
								</button>
							</li>
							<li>
								<Link href="/login" className="hover:text-primary transition-colors">
									Sign In
								</Link>
							</li>
						</ul>
					</div>

					<div>
						<h4 className="text-background mb-4 text-sm font-semibold tracking-wider uppercase">
							Compliance
						</h4>
						<ul className="text-background/60 space-y-2 text-sm">
							<li>BIR POS accreditation support</li>
							<li>X and Z Reading reports</li>
							<li>VAT, discount, void, and refund reports</li>
						</ul>
					</div>

					<div>
						<h4 className="text-background mb-4 text-sm font-semibold tracking-wider uppercase">
							Quanby
						</h4>
						<p className="text-background/60 text-sm leading-relaxed">
							POS + Accounting
							<br />
							Built for Philippine BIR compliance
						</p>
					</div>
				</div>
			</div>

			<div className="border-background/10 border-t">
				<div className="text-background/40 mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-5 text-xs sm:flex-row sm:px-6 lg:px-8">
					<span>© {new Date().getFullYear()} Quanby. All rights reserved.</span>
					<span>Quanby v1.0.0</span>
				</div>
			</div>
		</footer>
	)
}
