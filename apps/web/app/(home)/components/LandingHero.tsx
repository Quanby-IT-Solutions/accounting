"use client"

import { motion } from "framer-motion"
import Link from "next/link"
import { ArrowRight01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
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
    <section className="relative pt-32 pb-20 md:pt-40 md:pb-32 overflow-hidden">

      {/* Grid pattern — slightly more visible */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40'%3E%3Cpath d='M 40 0 L 0 0 0 40' fill='none' stroke='currentColor' stroke-width='0.6' stroke-opacity='0.10'/%3E%3C/svg%3E")`,
          maskImage:
            "radial-gradient(ellipse at center top, black 40%, transparent 78%)",
          WebkitMaskImage:
            "radial-gradient(ellipse at center top, black 40%, transparent 78%)",
        }}
      />

      {/* Green radial glow — top right */}
      <div
        aria-hidden="true"
        className="absolute pointer-events-none"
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
        className="absolute pointer-events-none"
        style={{
          bottom: "-80px",
          left: "-80px",
          width: "420px",
          height: "420px",
          background:
            "radial-gradient(circle, color-mix(in srgb, rgb(47,198,125) 10%, transparent) 0%, transparent 70%)",
        }}
      />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid lg:grid-cols-2 gap-12 items-center">

          <motion.div
            variants={fadeUp}
            initial="hidden"
            animate="show"
            transition={{ duration: 0.6 }}
          >
            <motion.span
              variants={fadeUp}
              transition={{ duration: 0.5, delay: 0.1 }}
              className="inline-flex items-center gap-2 rounded-full bg-primary/10 text-primary px-4 py-1.5 text-xs font-medium mb-6"
            >
              {hero.badge}
            </motion.span>

            <motion.h1
              variants={fadeUp}
              transition={{ duration: 0.6, delay: 0.15 }}
              className="text-4xl sm:text-5xl lg:text-6xl font-black leading-[1.1] tracking-tight text-foreground mb-6"
            >
              {hero.title}
              <span className="text-primary">{hero.titleHighlight}</span>
            </motion.h1>

            <motion.p
              variants={fadeUp}
              transition={{ duration: 0.6, delay: 0.2 }}
              className="text-lg text-muted-foreground max-w-xl mb-8 leading-relaxed"
            >
              {hero.subtitle}
            </motion.p>

            <motion.div
              variants={fadeUp}
              transition={{ duration: 0.6, delay: 0.28 }}
              className="flex flex-wrap gap-4"
            >
              <Link href="/auth/login">
                <Button size="lg" className="rounded-full px-8 gap-2">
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
            className="hidden lg:flex justify-center"
            aria-hidden="true"
          >
            <div className="relative w-95 h-80">
              <motion.div
                initial={{ opacity: 0, rotate: 6, y: 10 }}
                animate={{ opacity: 1, rotate: 3, y: 0 }}
                transition={{ duration: 0.7, delay: 0.4 }}
                className="absolute top-6 left-6 w-64 h-48 rounded-2xl border border-border bg-card shadow-[0px_1px_3px_hsl(0_0%_0%/0.17)] p-5"
              >
                <div className="h-3 w-24 rounded-full bg-primary/20 mb-3" />
                <div className="h-2 w-full rounded-full bg-muted mb-2" />
                <div className="h-2 w-3/4 rounded-full bg-muted mb-2" />
                <div className="h-2 w-5/6 rounded-full bg-muted mb-4" />
                <div className="flex gap-2">
                  <div className="h-8 w-8 rounded-lg bg-primary/15" />
                  <div className="h-8 w-8 rounded-lg bg-primary/15" />
                  <div className="h-8 w-8 rounded-lg bg-primary/15" />
                </div>
              </motion.div>
              <motion.div
                initial={{ opacity: 0, rotate: 2, y: 10 }}
                animate={{ opacity: 1, rotate: -2, y: 0 }}
                transition={{ duration: 0.7, delay: 0.5 }}
                className="absolute top-16 left-20 w-72 h-52 rounded-2xl border border-border bg-card shadow-[0px_4px_20px_hsl(0_0%_0%/0.12)] p-5"
              >
                <div className="flex items-center gap-2 mb-4">
                  <div className="h-4 w-4 rounded-full bg-primary" />
                  <div className="h-3 w-28 rounded-full bg-primary/20" />
                </div>
                <div className="space-y-2 mb-4">
                  <div className="h-2 w-full rounded-full bg-muted" />
                  <div className="h-2 w-2/3 rounded-full bg-muted" />
                </div>
                <div className="flex gap-3">
                  <div className="h-16 flex-1 rounded-xl bg-primary/10 flex items-center justify-center">
                    <div className="h-6 w-6 rounded-md bg-primary/30" />
                  </div>
                  <div className="h-16 flex-1 rounded-xl bg-muted flex items-center justify-center">
                    <div className="h-6 w-6 rounded-md bg-muted-foreground/20" />
                  </div>
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, scale: 0.8, y: -8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.65, type: "spring", stiffness: 200 }}
                className="absolute top-2 right-4 px-3 py-1.5 rounded-full bg-primary text-primary-foreground text-xs font-medium shadow-lg"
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