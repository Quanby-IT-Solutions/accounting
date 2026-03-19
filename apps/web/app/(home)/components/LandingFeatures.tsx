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
      <style>{`
        .feature-card {
          transition: border-color 0.22s ease, box-shadow 0.22s ease;
        }
        .feature-card:hover {
          border-color: color-mix(in srgb, rgb(47,198,125) 50%, rgb(41,41,41)) !important;
          box-shadow: 0 12px 32px -8px color-mix(in srgb, rgb(47,198,125) 18%, transparent);
        }
        .feature-card .glow-bg {
          opacity: 0;
          transition: opacity 0.3s ease;
        }
        .feature-card:hover .glow-bg {
          opacity: 1;
        }
        .feature-card .accent-bar {
          transform: scaleX(0);
          transform-origin: left;
          opacity: 0;
          transition: transform 0.3s ease, opacity 0.3s ease;
        }
        .feature-card:hover .accent-bar {
          transform: scaleX(1);
          opacity: 1;
        }
        .feature-card .card-title {
          transition: color 0.2s ease;
        }
        .feature-card:hover .card-title {
          color: rgb(47,198,125);
        }
        .feature-card .icon-box {
          transition: transform 0.2s ease, background-color 0.2s ease;
        }
        .feature-card:hover .icon-box {
          transform: scale(1.12);
          background-color: color-mix(in srgb, rgb(47,198,125) 22%, rgb(23,23,23)) !important;
        }
        @media (prefers-reduced-motion: reduce) {
          .feature-card,
          .feature-card .glow-bg,
          .feature-card .accent-bar,
          .feature-card .card-title,
          .feature-card .icon-box {
            transition: none !important;
          }
          .feature-card:hover {
            transform: none !important;
          }
        }
      `}</style>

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
              className="feature-card rounded-2xl p-6 relative overflow-hidden cursor-default"
              whileHover={{ y: -7 }}
              transition={{ y: { duration: 0.2, ease: "easeOut" } }}
              style={{
                backgroundColor: "rgb(23,23,23)",
                border: "1px solid rgb(41,41,41)",
              }}
            >
              {/* Green radial glow — fades in on hover */}
              <div
                className="glow-bg absolute inset-0 rounded-2xl pointer-events-none"
                style={{
                  background:
                    "radial-gradient(ellipse 80% 60% at 50% 110%, color-mix(in srgb, rgb(47,198,125) 10%, transparent), transparent)",
                }}
              />

              {/* Icon */}
              <div
                className="icon-box w-10 h-10 rounded-xl flex items-center justify-center mb-4 relative z-10"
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
                className="card-title relative z-10 text-base font-semibold mb-2"
                style={{ color: "white" }}
              >
                {f.title}
              </h3>

              <p
                className="relative z-10 text-sm leading-relaxed"
                style={{ color: "rgb(190,190,190)" }}
              >
                {f.desc}
              </p>

              {/* Bottom accent bar */}
              <div
                className="accent-bar relative z-10 mt-5 h-0.5 rounded-full"
                style={{
                  background:
                    "linear-gradient(to right, rgb(47,198,125), color-mix(in srgb, rgb(47,198,125) 20%, transparent))",
                }}
              />
            </motion.div>
          ))}
        </motion.div>
      </div>
    </section>
  )
}