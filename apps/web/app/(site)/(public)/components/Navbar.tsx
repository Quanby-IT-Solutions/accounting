"use client"

import { useEffect, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { motion, useScroll } from "framer-motion"

import { Button } from "@/core/components/ui/button"

export function Navbar() {
	const [scrolled, setScrolled] = useState(false)
	const { scrollY } = useScroll()

	useEffect(() => {
		const unsubscribe = scrollY.on("change", y => {
			setScrolled(y > 20)
		})
		return unsubscribe
	}, [scrollY])

	return (
		<motion.header
			initial={{ opacity: 0, y: -16 }}
			animate={{ opacity: 1, y: 0 }}
			transition={{ duration: 0.5, ease: "easeOut" }}
			className={`fixed top-0 right-0 left-0 z-50 transition-all duration-300 ${
				scrolled ? "bg-background/80 border-border/60 border-b backdrop-blur-md" : "bg-transparent"
			}`}
		>
			<div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
				<div className="flex h-16 items-center justify-between">
					{/* Logo + wordmark */}
					<Link href="/" className="group flex items-center gap-2.5">
						<motion.div
							whileHover={{ scale: 1.05 }}
							transition={{ type: "spring", stiffness: 300, damping: 20 }}
							className="relative h-8 w-8 shrink-0"
						>
							<Image
								src="/QAS.jpeg"
								alt="QAS accounting logo"
								fill
								className="rounded-lg bg-white object-contain ring-1 ring-[#204888]/15"
								priority
							/>
						</motion.div>
						<div className="flex flex-col leading-tight">
							<span className="text-foreground text-sm font-bold tracking-tight">QAcctg</span>
							<span className="text-muted-foreground text-[10px] tracking-wide">
								POS + Accounting
							</span>
						</div>
					</Link>

					{/* Nav links */}
					<nav className="hidden items-center gap-6 md:flex">
						{[
							{ label: "Features", id: "features" },
							{ label: "Reports", id: "reports" },
							{ label: "How It Works", id: "how-it-works" },
						].map(item => (
							<button
								key={item.id}
								onClick={() =>
									document.getElementById(item.id)?.scrollIntoView({ behavior: "smooth" })
								}
								className="text-muted-foreground hover:text-foreground text-sm transition-colors"
							>
								{item.label}
							</button>
						))}
					</nav>

					{/* Sign In */}
					<Link href="/login">
						<Button
							size="sm"
							variant={scrolled ? "default" : "outline"}
							className="rounded-full px-5 transition-all duration-300"
						>
							Sign In
						</Button>
					</Link>
				</div>
			</div>
		</motion.header>
	)
}
