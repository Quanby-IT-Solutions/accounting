"use client"

import { motion } from "framer-motion"

interface ReportsShowcaseProps {
  reports: string[]
}

export function ReportsShowcase({ reports }: ReportsShowcaseProps) {

  const tripled = [...reports, ...reports, ...reports]

  return (
    <section id="reports" className="py-20 md:py-28 overflow-hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center mb-12">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.4 }}
          transition={{ duration: 0.55 }}
          className="space-y-4"
        >
          <span className="inline-block rounded-full bg-primary/10 text-primary px-4 py-1.5 text-xs font-medium">
            Reports
          </span>
          <h2 className="text-3xl sm:text-4xl font-bold text-foreground">
            COA &amp; GAM Compliant Reports
          </h2>
          <p className="text-muted-foreground max-w-2xl mx-auto">
            Generate all required government accounting and property management
            reports with one click.
          </p>
        </motion.div>
      </div>

      <div className="relative">
        <div className="absolute left-0 top-0 bottom-0 w-24 bg-linear-to-r from-background to-transparent z-10 pointer-events-none" />
        <div className="absolute right-0 top-0 bottom-0 w-24 bg-linear-to-l from-background to-transparent z-10 pointer-events-none" />


        <div className="overflow-hidden">
          <div
            className="flex w-max"
            style={{ animation: "marquee-left 32s linear infinite" }}
            aria-hidden="true"
          >
            {tripled.map((r, i) => (
              <span
                key={`${r}-${i}`}
                className="inline-flex items-center mx-2 rounded-full border border-primary/30 bg-primary/5 text-primary px-5 py-2 text-sm font-mono font-medium whitespace-nowrap"
              >
                {r}
              </span>
            ))}
          </div>
        </div>

        <style>{`
          @keyframes marquee-left {
            0%   { transform: translateX(0); }
            100% { transform: translateX(-33.333%); }
          }
        `}</style>

        <ul className="sr-only">
          {reports.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </div>
    </section>
  )
}