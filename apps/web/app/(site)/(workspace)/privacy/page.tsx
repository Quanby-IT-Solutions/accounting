import Link from "next/link"

import { Button } from "@/core/components/ui/button"

export default function UnderDevelopmentPage() {
	return (
		<main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-4 text-center">
			<div
				aria-hidden="true"
				className="pointer-events-none absolute inset-0"
				style={{
					backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40'%3E%3Cpath d='M 40 0 L 0 0 0 40' fill='none' stroke='currentColor' stroke-width='0.5' stroke-opacity='0.07'/%3E%3C/svg%3E")`,
					maskImage: "radial-gradient(ellipse at center, black 40%, transparent 80%)",
					WebkitMaskImage: "radial-gradient(ellipse at center, black 40%, transparent 80%)",
				}}
			/>

			<div
				aria-hidden="true"
				className="pointer-events-none absolute inset-0"
				style={{
					background:
						"radial-gradient(ellipse at center, color-mix(in srgb, rgb(47,198,125) 8%, transparent), transparent 65%)",
				}}
			/>

			<div
				data-page-enter-item=""
				data-page-enter-role="surface"
				className="relative max-w-md space-y-6"
			>
				<div className="mb-2 flex justify-center">
					<div className="bg-primary/10 border-primary/20 flex h-20 w-20 items-center justify-center rounded-2xl border">
						<svg
							xmlns="http://www.w3.org/2000/svg"
							width="36"
							height="36"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							strokeWidth="1.5"
							strokeLinecap="round"
							strokeLinejoin="round"
							className="text-primary"
						>
							<path d="M12 2L2 7l10 5 10-5-10-5z" />
							<path d="M2 17l10 5 10-5" />
							<path d="M2 12l10 5 10-5" />
						</svg>
					</div>
				</div>

				<span className="bg-primary/10 text-primary inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-medium">
					🚧 Coming Soon
				</span>

				<h1 className="text-foreground text-3xl font-black tracking-tight sm:text-4xl">
					Under Development
				</h1>

				<p className="text-muted-foreground leading-relaxed">
					This section is currently being built. Check back soon — we&apos;re working hard to bring
					this feature to Quanby Computerized Accounting System.
				</p>

				<div className="flex flex-wrap justify-center gap-3 pt-2">
					<Link href="/">
						<Button size="lg" className="rounded-full px-8">
							Back to Home
						</Button>
					</Link>
					<Link href="/login">
						<Button variant="outline" size="lg" className="rounded-full px-8">
							Sign In
						</Button>
					</Link>
				</div>

				<p className="text-muted-foreground/60 pt-2 text-xs">
					Quanby Computerized Accounting System powered by Quanby Solutions Inc
				</p>
			</div>
		</main>
	)
}
