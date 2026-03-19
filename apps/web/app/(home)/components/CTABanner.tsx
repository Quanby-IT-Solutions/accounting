"use client"

import { motion } from "framer-motion"
import Link from "next/link"
import { Button } from "@/core/components/ui/button"

export function CTABanner() {
  return (
    <section
      className="relative py-16 md:py-24 overflow-hidden"
      style={{ backgroundColor: "rgb(18,18,18)" }}
    >
      <style>{`
        .dark .cta-banner-bg { background-color: rgb(13,13,13) !important; }
      `}</style>
      <div className="cta-banner-bg absolute inset-0" />

      <div
        className="absolute inset-0 pointer-events-none"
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
        className="relative max-w-7xl mx-auto px-4 md:px-8 text-center space-y-6"
      >
        <h2
          className="text-3xl md:text-4xl font-bold"
          style={{ color: "white" }}
        >
          Ready to Modernize Your Agency&apos;s Records?
        </h2>
        <p className="max-w-xl mx-auto" style={{ color: "rgb(190,190,190)" }}>
          Join PCIC in digitizing government property and supply management the
          right way.
        </p>
        <Link href="/auth/login">
          <Button className="rounded-full px-10 h-12 text-base font-medium mt-2">
            Get Started
          </Button>
        </Link>
        <p className="text-xs pt-4" style={{ color: "rgb(112,112,112)" }}>
          Authorized personnel only. Contact your administrator for access.
        </p>
      </motion.div>
    </section>
  )
}