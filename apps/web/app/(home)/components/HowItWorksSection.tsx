"use client"

import { motion } from "framer-motion"
import { ArrowRight01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import type { LandingStep } from "../types"

interface HowItWorksSectionProps {
  steps: LandingStep[]
}

const containerVariants = {
  hidden: {},
  show: {
    transition: { staggerChildren: 0.12 },
  },
}

const stepVariants = {
  hidden: { opacity: 0, y: 32 },
  show: { opacity: 1, y: 0, transition: { duration: 0.55 } },
}

export function HowItWorksSection({ steps }: HowItWorksSectionProps) {
  return (
    <section id="how-it-works" className="relative py-16 md:py-24 overflow-hidden">
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40'%3E%3Cpath d='M 40 0 L 0 0 0 40' fill='none' stroke='currentColor' stroke-width='0.5' stroke-opacity='0.06'/%3E%3C/svg%3E")`,
          maskImage: "radial-gradient(ellipse at center, black 50%, transparent 85%)",
          WebkitMaskImage: "radial-gradient(ellipse at center, black 50%, transparent 85%)",
        }}
      />

      <div className="relative max-w-7xl mx-auto px-4 md:px-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.4 }}
          transition={{ duration: 0.55 }}
          className="text-center mb-14 space-y-4"
        >
          <span className="inline-block rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground">
            How It Works
          </span>
          <h2 className="text-3xl md:text-4xl font-bold text-foreground">
            Simple Steps to Get Started
          </h2>
          <p className="max-w-2xl mx-auto text-muted-foreground">
            From login to report generation — streamlined for government efficiency.
          </p>
        </motion.div>

        <motion.div
          variants={containerVariants}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, amount: 0.2 }}
          className="flex flex-col lg:flex-row items-stretch gap-6"
        >
          {steps.map((step, i) => (
            <div key={step.num} className="contents">
              <motion.div
                variants={stepVariants}
                className="flex-1 rounded-2xl p-8 bg-card border border-border step-card-hover relative overflow-hidden"
              >
                <span className="absolute top-4 right-6 text-7xl font-bold text-primary/15 select-none leading-none">
                  {step.num}
                </span>

                <div
                  className="w-12 h-12 rounded-xl flex items-center justify-center mb-5"
                  style={{
                    backgroundColor:
                      "color-mix(in srgb, rgb(47,198,125) 12%, hsl(var(--card)))",
                  }}
                >
                  <HugeiconsIcon
                    icon={step.icon}
                    size={20}
                    strokeWidth={2}
                    className="text-primary"
                    aria-hidden="true"
                  />
                </div>

                <h3 className="text-lg font-semibold text-foreground mb-2">
                  {step.title}
                </h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {step.desc}
                </p>

                <div className="mt-6 h-0.75 w-full rounded-full bg-primary" />
              </motion.div>

              {i < steps.length - 1 && (
                <motion.div
                  variants={stepVariants}
                  className="hidden lg:flex items-center justify-center text-primary/60"
                  aria-hidden="true"
                >
                  <HugeiconsIcon icon={ArrowRight01Icon} size={24} strokeWidth={2} />
                </motion.div>
              )}
            </div>
          ))}
        </motion.div>
      </div>
    </section>
  )
}