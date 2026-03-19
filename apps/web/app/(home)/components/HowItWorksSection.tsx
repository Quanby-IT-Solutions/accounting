"use client"

import { motion } from "framer-motion"
import type { Variants } from "framer-motion"
import { ArrowRight01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import type { LandingStep } from "../types"

interface HowItWorksSectionProps {
  steps: LandingStep[]
}

const containerVariants: Variants = {
  hidden: {},
  show: {
    transition: { staggerChildren: 0.12 },
  },
}

const stepVariants: Variants = {
  hidden: { opacity: 0, y: 32 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
  },
}

export function HowItWorksSection({ steps }: HowItWorksSectionProps) {
  return (
    <section id="how-it-works" className="relative py-16 md:py-24 overflow-hidden">
      {/* Grid background */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40'%3E%3Cpath d='M 40 0 L 0 0 0 40' fill='none' stroke='currentColor' stroke-width='0.5' stroke-opacity='0.10'/%3E%3C/svg%3E")`,
          maskImage: "radial-gradient(ellipse at center, black 50%, transparent 85%)",
          WebkitMaskImage: "radial-gradient(ellipse at center, black 50%, transparent 85%)",
        }}
      />

      {/* Green radial glow in background */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            "radial-gradient(ellipse 65% 55% at 50% 100%, color-mix(in srgb, rgb(47,198,125) 12%, transparent), transparent)",
        }}
      />

      <style>{`
        .step-card {
          transition: border-color 0.22s ease, box-shadow 0.22s ease;
        }
        .step-card:hover {
          border-color: color-mix(in srgb, rgb(47,198,125) 50%, var(--border)) !important;
          box-shadow:
            0 8px 28px -6px color-mix(in srgb, rgb(47,198,125) 28%, transparent),
            0 0 0 1px color-mix(in srgb, rgb(47,198,125) 20%, transparent);
        }
        .step-card .glow-overlay {
          opacity: 0;
          transition: opacity 0.3s ease;
        }
        .step-card:hover .glow-overlay {
          opacity: 1;
        }
        .step-card .accent-bar {
          transform-origin: left;
          transform: scaleX(0.3);
          opacity: 0.4;
          transition: transform 0.35s ease, opacity 0.35s ease;
        }
        .step-card:hover .accent-bar {
          transform: scaleX(1);
          opacity: 1;
        }
        .step-card .step-title {
          transition: color 0.2s ease;
        }
        .step-card:hover .step-title {
          color: rgb(47,198,125);
        }
        .step-card .step-num {
          transition: opacity 0.3s ease;
          opacity: 0.15;
        }
        .step-card:hover .step-num {
          opacity: 0.25;
        }
        @media (prefers-reduced-motion: reduce) {
          .step-card,
          .step-card .glow-overlay,
          .step-card .accent-bar,
          .step-card .step-title,
          .step-card .step-num {
            transition: none !important;
          }
        }
      `}</style>

      <div className="relative max-w-7xl mx-auto px-4 md:px-8">
        {/* Header */}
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

        {/* Steps */}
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
                whileHover={{ y: -7 }}
                transition={{ y: { duration: 0.2, ease: "easeOut" } }}
                className="step-card group flex-1 rounded-2xl p-8 bg-card border border-border relative overflow-hidden cursor-default"
              >
                {/* Subtle green glow on hover */}
                <div
                  className="glow-overlay absolute inset-0 rounded-2xl pointer-events-none"
                  style={{
                    background:
                      "radial-gradient(ellipse 80% 60% at 50% 120%, color-mix(in srgb, rgb(47,198,125) 10%, transparent), transparent)",
                  }}
                />

                {/* Step number watermark */}
                <span className="step-num absolute top-4 right-6 text-7xl font-bold text-primary select-none leading-none">
                  {step.num}
                </span>

                {/* Icon container */}
                <motion.div
                  className="w-12 h-12 rounded-xl flex items-center justify-center mb-5 relative z-10"
                  whileHover={{ scale: 1.1 }}
                  transition={{ type: "spring", stiffness: 300, damping: 18 }}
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
                </motion.div>

                <h3 className="step-title relative z-10 text-lg font-semibold text-foreground mb-2">
                  {step.title}
                </h3>
                <p className="relative z-10 text-sm text-muted-foreground leading-relaxed">
                  {step.desc}
                </p>

                {/* Bottom accent bar */}
                <div
                  className="accent-bar mt-6 h-0.5 rounded-full"
                  style={{
                    background:
                      "linear-gradient(to right, rgb(47,198,125), color-mix(in srgb, rgb(47,198,125) 20%, transparent))",
                  }}
                />
              </motion.div>

              {/* Arrow between steps */}
              {i < steps.length - 1 && (
                <motion.div
                  variants={stepVariants}
                  className="hidden lg:flex items-center justify-center"
                  aria-hidden="true"
                >
                  <motion.div
                    animate={{ x: [0, 5, 0] }}
                    transition={{ repeat: Infinity, duration: 1.6, ease: "easeInOut" }}
                    style={{ color: "rgb(47,198,125)" }}
                  >
                    <HugeiconsIcon icon={ArrowRight01Icon} size={24} strokeWidth={2} />
                  </motion.div>
                </motion.div>
              )}
            </div>
          ))}
        </motion.div>
      </div>
    </section>
  )
}