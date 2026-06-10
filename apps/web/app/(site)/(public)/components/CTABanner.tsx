"use client"

import Link from "next/link"
import { motion } from "framer-motion"

import { Button } from "@/core/components/ui/button"

export function CTABanner() {
	return (
		<section
			className="relative overflow-hidden py-16 md:py-24"
			style={{ backgroundColor: "rgb(18,18,18)" }}
		>
			<style>{`
        .dark .cta-banner-bg { background-color: rgb(13,13,13) !important; }
      `}</style>
			<div className="cta-banner-bg absolute inset-0" />

			<div
				className="pointer-events-none absolute inset-0"
				style={{
					background:
						"radial-gradient(ellipse at center, color-mix(in srgb, rgb(47,198,125) 12%, transparent), transparent 70%)",
				}}
				aria-hidden="true"
			/>

			<motion.div
				initial={{ opacity: 0, y: 24 }}
				whileInView={{ opacity: 1, y: 0 }}
				viewport={{ once: true, amount: 0.5 }}
				transition={{ duration: 0.6 }}
				className="relative mx-auto max-w-7xl space-y-6 px-4 text-center md:px-8"
			>
				<h2 className="text-3xl font-bold md:text-4xl" style={{ color: "white" }}>
					Ready to Modernize Your Agency&apos;s Records?
				</h2>
				<p className="mx-auto max-w-xl" style={{ color: "rgb(190,190,190)" }}>
					Use Quanby to run BIR-compliant POS sales, accounting, and reports the right way.
				</p>
				<Link href="/login">
					<Button className="mt-2 h-12 rounded-full px-10 text-base font-medium">
						Get Started
					</Button>
				</Link>
				<p className="pt-4 text-xs" style={{ color: "rgb(112,112,112)" }}>
					Authorized personnel only. Contact your administrator for access.
				</p>
			</motion.div>
		</section>
	)
}
