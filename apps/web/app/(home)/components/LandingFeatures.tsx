"use client"

import { motion } from "framer-motion"
import { HugeiconsIcon } from "@hugeicons/react"
import type { LandingFeature } from "../types"

interface LandingFeaturesProps {
  features: LandingFeature[]
}

const containerVariants = {
  hidden: {},
  show: {
    transition: {
      staggerChildren: 0.08,
    },
  },
}

const cardVariants = {
  hidden: { opacity: 0, y: 28 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5 } },
}

export function LandingFeatures({ features }: LandingFeaturesProps) {
  return (
    <section
      id="features"
      className="py-16 md:py-24"
      style={{ backgroundColor: "rgb(18,18,18)" }}
    >
      <div className="max-w-7xl mx-auto px-4 md:px-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.4 }}
          transition={{ duration: 0.55 }}
          className="text-center mb-14 space-y-4"
        >
          <span
            className="inline-block rounded-full bg-primary px-4 py-1.5 text-xs font-semibold"
            style={{ color: "white" }}
          >
            Features
          </span>
          <h2
            className="text-3xl md:text-4xl font-bold"
            style={{ color: "white" }}
          >
            Everything You Need for Government Asset Management
          </h2>
          <p className="max-w-2xl mx-auto" style={{ color: "rgb(190,190,190)" }}>
            Purpose-built tools for Philippine government agencies to manage
            property, supplies, and reporting with full regulatory compliance.
          </p>
        </motion.div>

        <motion.div
          variants={containerVariants}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, amount: 0.15 }}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"
        >
          {features.map((f) => (
            <motion.div
              key={f.title}
              variants={cardVariants}
              className="rounded-2xl p-6 card-hover transition-shadow"
              style={{
                backgroundColor: "rgb(23,23,23)",
                border: "1px solid rgb(41,41,41)",
              }}
            >
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center mb-4"
                style={{
                  backgroundColor:
                    "color-mix(in srgb, rgb(47,198,125) 12%, rgb(23,23,23))",
                }}
              >
                <HugeiconsIcon
                  icon={f.icon}
                  size={20}
                  strokeWidth={2}
                  style={{ color: "rgb(47,198,125)" }}
                  aria-hidden="true"
                />
              </div>
              <h3
                className="text-base font-semibold mb-2"
                style={{ color: "white" }}
              >
                {f.title}
              </h3>
              <p
                className="text-sm leading-relaxed"
                style={{ color: "rgb(190,190,190)" }}
              >
                {f.desc}
              </p>
            </motion.div>
          ))}
        </motion.div>
      </div>
    </section>
  )
}