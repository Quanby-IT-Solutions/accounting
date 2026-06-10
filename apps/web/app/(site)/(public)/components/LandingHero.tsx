"use client"

import Link from "next/link"
import { ArrowRight01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { motion } from "framer-motion"

import { Button } from "@/core/components/ui/button"

import type { LandingHero } from "../types"

interface LandingHeroProps {
	hero: LandingHero
	featuresId?: string
}

const fadeUp = {
	hidden: { opacity: 0, y: 24 },
	show: { opacity: 1, y: 0 },
}

const fadeRight = {
	hidden: { opacity: 0, x: 40 },
	show: { opacity: 1, x: 0 },
}

export function LandingHero({ hero, featuresId = "features" }: LandingHeroProps) {
	const scrollToFeatures = () => {
		document.getElementById(featuresId)?.scrollIntoView({ behavior: "smooth" })
	}

	return (
		<section className="relative overflow-hidden pt-32 pb-20 md:pt-40 md:pb-32">
			{/* Grid pattern — slightly more visible */}
			<div
				aria-hidden="true"
				className="pointer-events-none absolute inset-0"
				style={{
					backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40'%3E%3Cpath d='M 40 0 L 0 0 0 40' fill='none' stroke='currentColor' stroke-width='0.6' stroke-opacity='0.10'/%3E%3C/svg%3E")`,
					maskImage: "radial-gradient(ellipse at center top, black 40%, transparent 78%)",
					WebkitMaskImage: "radial-gradient(ellipse at center top, black 40%, transparent 78%)",
				}}
			/>

			{/* Green radial glow — top right */}
			<div
				aria-hidden="true"
				className="pointer-events-none absolute"
				style={{
					top: "-80px",
					right: "-80px",
					width: "480px",
					height: "480px",
					background:
						"radial-gradient(circle, color-mix(in srgb, rgb(47,198,125) 14%, transparent) 0%, transparent 70%)",
				}}
			/>

			{/* Green radial glow — bottom left */}
			<div
				aria-hidden="true"
				className="pointer-events-none absolute"
				style={{
					bottom: "-80px",
					left: "-80px",
					width: "420px",
					height: "420px",
					background:
						"radial-gradient(circle, color-mix(in srgb, rgb(47,198,125) 10%, transparent) 0%, transparent 70%)",
				}}
			/>

			<div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
				<div className="grid items-center gap-12 lg:grid-cols-2">
					<motion.div
						variants={fadeUp}
						initial="hidden"
						animate="show"
						transition={{ duration: 0.6 }}
					>
						<motion.span
							variants={fadeUp}
							transition={{ duration: 0.5, delay: 0.1 }}
							className="bg-primary/10 text-primary mb-6 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-medium"
						>
							{hero.badge}
						</motion.span>

						<motion.h1
							variants={fadeUp}
							transition={{ duration: 0.6, delay: 0.15 }}
							className="text-foreground mb-6 text-4xl leading-[1.1] font-black tracking-tight sm:text-5xl lg:text-6xl"
						>
							{hero.title}
							<span className="text-primary">{hero.titleHighlight}</span>
						</motion.h1>

						<motion.p
							variants={fadeUp}
							transition={{ duration: 0.6, delay: 0.2 }}
							className="text-muted-foreground mb-8 max-w-xl text-lg leading-relaxed"
						>
							{hero.subtitle}
						</motion.p>

						<motion.div
							variants={fadeUp}
							transition={{ duration: 0.6, delay: 0.28 }}
							className="flex flex-wrap gap-4"
						>
							<Link href="/login">
								<Button size="lg" className="gap-2 rounded-full px-8">
									{hero.ctaPrimary}
									<HugeiconsIcon icon={ArrowRight01Icon} size={18} />
								</Button>
							</Link>
							<Button
								variant="outline"
								size="lg"
								className="rounded-full px-8"
								onClick={scrollToFeatures}
							>
								{hero.ctaSecondary}
							</Button>
						</motion.div>
					</motion.div>

					<motion.div
						variants={fadeRight}
						initial="hidden"
						animate="show"
						transition={{ duration: 0.7, delay: 0.2 }}
						className="hidden justify-center lg:flex"
						aria-hidden="true"
					>
						<div className="relative h-80 w-95">
							<motion.div
								initial={{ opacity: 0, rotate: 6, y: 10 }}
								animate={{ opacity: 1, rotate: 3, y: 0 }}
								transition={{ duration: 0.7, delay: 0.4 }}
								className="border-border bg-card absolute top-6 left-6 h-48 w-64 rounded-2xl border p-5 shadow-[0px_1px_3px_hsl(0_0%_0%/0.17)]"
							>
								<div className="bg-primary/20 mb-3 h-3 w-24 rounded-full" />
								<div className="bg-muted mb-2 h-2 w-full rounded-full" />
								<div className="bg-muted mb-2 h-2 w-3/4 rounded-full" />
								<div className="bg-muted mb-4 h-2 w-5/6 rounded-full" />
								<div className="flex gap-2">
									<div className="bg-primary/15 h-8 w-8 rounded-lg" />
									<div className="bg-primary/15 h-8 w-8 rounded-lg" />
									<div className="bg-primary/15 h-8 w-8 rounded-lg" />
								</div>
							</motion.div>
							<motion.div
								initial={{ opacity: 0, rotate: 2, y: 10 }}
								animate={{ opacity: 1, rotate: -2, y: 0 }}
								transition={{ duration: 0.7, delay: 0.5 }}
								className="border-border bg-card absolute top-16 left-20 h-52 w-72 rounded-2xl border p-5 shadow-[0px_4px_20px_hsl(0_0%_0%/0.12)]"
							>
								<div className="mb-4 flex items-center gap-2">
									<div className="bg-primary h-4 w-4 rounded-full" />
									<div className="bg-primary/20 h-3 w-28 rounded-full" />
								</div>
								<div className="mb-4 space-y-2">
									<div className="bg-muted h-2 w-full rounded-full" />
									<div className="bg-muted h-2 w-2/3 rounded-full" />
								</div>
								<div className="flex gap-3">
									<div className="bg-primary/10 flex h-16 flex-1 items-center justify-center rounded-xl">
										<div className="bg-primary/30 h-6 w-6 rounded-md" />
									</div>
									<div className="bg-muted flex h-16 flex-1 items-center justify-center rounded-xl">
										<div className="bg-muted-foreground/20 h-6 w-6 rounded-md" />
									</div>
								</div>
							</motion.div>

							<motion.div
								initial={{ opacity: 0, scale: 0.8, y: -8 }}
								animate={{ opacity: 1, scale: 1, y: 0 }}
								transition={{ duration: 0.5, delay: 0.65, type: "spring", stiffness: 200 }}
								className="bg-primary text-primary-foreground absolute top-2 right-4 rounded-full px-3 py-1.5 text-xs font-medium shadow-lg"
							>
								{hero.floatingBadge}
							</motion.div>
						</div>
					</motion.div>
				</div>
			</div>
		</section>
	)
}
