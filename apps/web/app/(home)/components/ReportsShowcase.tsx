"use client"

import { useRef } from "react"
import { motion, useAnimationFrame, useMotionValue, useTransform } from "framer-motion"

const REPORTS: { abbr: string; full: string }[] = [
  { abbr: "PR",       full: "Purchase Request" },
  { abbr: "RIS",      full: "Requisition & Issue Slip" },
  { abbr: "SC",       full: "Stock Card" },
  { abbr: "PC",       full: "Property Card" },
  { abbr: "IAR",      full: "Inspection & Acceptance Report" },
  { abbr: "ICS",      full: "Inventory Custodian Slip" },
  { abbr: "PAR",      full: "Property Acknowledgement Receipt" },
  { abbr: "RSMI",     full: "Report of Supplies & Materials Issued" },
  { abbr: "WMR",      full: "Waste Material Report" },
  { abbr: "RLSDDP",   full: "Report of Lost / Stolen / Damaged Property" },
  { abbr: "PTR",      full: "Property Transfer Report" },
  { abbr: "IIRUP",    full: "Inspection Report of Unserviceable Property" },
  { abbr: "PPELC",    full: "PPE Ledger Card" },
  { abbr: "RPCI",     full: "Physical Count of Inventories" },
  { abbr: "RPCPPE",   full: "Physical Count of PPE" },
  { abbr: "SPC",      full: "Semi-Expendable Property Card" },
  { abbr: "SPLC",     full: "Semi-Expendable Ledger Card" },
  { abbr: "RegSPI",   full: "Registry of Semi-Expendable Property Issued" },
  { abbr: "ITR",      full: "Inventory Transfer Report" },
  { abbr: "RRSP",     full: "Receipt of Returned Semi-Expendable Property" },
  { abbr: "RSPI",     full: "Report of Semi-Expendable Property Issued" },
  { abbr: "RPCSP",    full: "Physical Count of Semi-Expendable Property" },
  { abbr: "RLSDDSP",  full: "Report of Lost / Stolen Semi-Expendable Property" },
  { abbr: "IIRUSP",   full: "Inspection Report — Unserviceable Semi-Expendable" },
  { abbr: "Compile",  full: "Compiled Report Packages" },
]

const ROW_A = REPORTS.slice(0, 13)
const ROW_B = REPORTS.slice(12)

function BadgeCard({ abbr, full }: { abbr: string; full: string }) {
  return (
    <motion.div
      whileHover={{ y: -3, scale: 1.03 }}
      transition={{ type: "spring", stiffness: 300, damping: 20 }}
      className="report-badge group mx-2 shrink-0 w-[148px] px-4 py-3.5 rounded-2xl cursor-default select-none"
      style={{
        backgroundColor: "white",
        border: "1px solid color-mix(in srgb, rgb(47,198,125) 30%, transparent)",
      }}
    >
      <span
        className="block text-sm font-bold tracking-wide leading-tight transition-colors duration-200 group-hover:text-white"
        style={{ color: "rgb(22,163,74)" }}
      >
        {abbr}
      </span>
      <span
        className="block text-[10.5px] leading-snug mt-1 line-clamp-2 transition-colors duration-200 group-hover:text-white/80"
        style={{ color: "rgb(82,82,82)" }}
      >
        {full}
      </span>
    </motion.div>
  )
}

// Infinite ticker using useAnimationFrame — direction: -1 = left, 1 = right
function MarqueRow({
  items,
  speed = 40,
  direction = -1,
}: {
  items: { abbr: string; full: string }[]
  speed?: number
  direction?: 1 | -1
}) {
  const x = useMotionValue(0)
  const containerRef = useRef<HTMLDivElement>(null)
  // We render items twice — loop resets when we've moved one full copy width
  const doubled = [...items, ...items]

  useAnimationFrame((_, delta) => {
    const el = containerRef.current
    if (!el) return
    const halfWidth = el.scrollWidth / 2
    const current = x.get()
    let next = current + (direction * speed * delta) / 1000

    // Reset to create seamless loop
    if (direction === -1 && next <= -halfWidth) next += halfWidth
    if (direction === 1 && next >= 0) next -= halfWidth

    x.set(next)
  })

  return (
    <div className="relative overflow-hidden">
      {/* Fade masks — must match section bg */}
      <div
        className="absolute left-0 top-0 bottom-0 w-24 z-10 pointer-events-none"
        style={{
          background:
            "linear-gradient(to right, color-mix(in srgb, rgb(47,198,125) 10%, white), transparent)",
        }}
      />
      <div
        className="absolute right-0 top-0 bottom-0 w-24 z-10 pointer-events-none"
        style={{
          background:
            "linear-gradient(to left, color-mix(in srgb, rgb(47,198,125) 10%, white), transparent)",
        }}
      />

      <motion.div
        ref={containerRef}
        className="flex w-max"
        style={{ x }}
        // Start row B offset so the two rows feel different
        initial={{ x: direction === 1 ? -600 : 0 }}
      >
        {doubled.map((r, i) => (
          <BadgeCard key={`${r.abbr}-${i}`} {...r} />
        ))}
      </motion.div>
    </div>
  )
}

interface ReportsShowcaseProps {
  reports?: string[]
}

export function ReportsShowcase({ reports }: ReportsShowcaseProps) {
  return (
    <section
      id="reports"
      className="relative py-20 md:py-28 overflow-hidden"
      style={{
        backgroundColor: "color-mix(in srgb, rgb(47,198,125) 10%, white)",
        borderTop:
          "1px solid color-mix(in srgb, rgb(47,198,125) 25%, transparent)",
        borderBottom:
          "1px solid color-mix(in srgb, rgb(47,198,125) 25%, transparent)",
      }}
    >
      {/* Subtle center glow */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            "radial-gradient(ellipse 60% 40% at 50% 50%, color-mix(in srgb, rgb(47,198,125) 10%, transparent), transparent)",
        }}
      />

      {/* Header */}
      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center mb-14">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.4 }}
          transition={{ duration: 0.55 }}
          className="space-y-4"
        >
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold"
            style={{
              backgroundColor: "color-mix(in srgb, rgb(47,198,125) 18%, white)",
              color: "rgb(22,163,74)",
              border:
                "1px solid color-mix(in srgb, rgb(47,198,125) 35%, transparent)",
            }}
          >
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: "rgb(47,198,125)" }}
            />
            Supported Reports
          </span>

          <h2
            className="text-3xl sm:text-4xl font-bold"
            style={{ color: "rgb(23,23,23)" }}
          >
            All GAM-Prescribed Reports,{" "}
            <span style={{ color: "rgb(22,163,74)" }}>In One Place</span>
          </h2>

          <p
            className="max-w-xl mx-auto text-sm leading-relaxed"
            style={{ color: "rgb(82,82,82)" }}
          >
            From procurement to disposal — every COA report type supported
            out of the box, ready for PDF or XLSX export.
          </p>
        </motion.div>
      </div>

      {/* Two rows — Row A goes left, Row B goes right */}
      <div className="relative z-10 space-y-4">
        <MarqueRow items={ROW_A} speed={45} direction={-1} />
        <MarqueRow items={ROW_B} speed={38} direction={1} />
      </div>

      {/* Bottom stat strip */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.5 }}
        transition={{ duration: 0.5, delay: 0.2 }}
        className="relative z-10 flex justify-center mt-12"
      >
        <div
          className="flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium"
          style={{
            backgroundColor: "color-mix(in srgb, rgb(47,198,125) 12%, white)",
            border:
              "1px solid color-mix(in srgb, rgb(47,198,125) 30%, transparent)",
            color: "rgb(82,82,82)",
          }}
        >
          <span
            className="text-base font-bold"
            style={{ color: "rgb(22,163,74)" }}
          >
            25+
          </span>
          report types · COA &amp; GAM aligned · PDF &amp; XLSX export
        </div>
      </motion.div>

      {/* Screen reader list */}
      <ul className="sr-only">
        {REPORTS.map((r) => (
          <li key={r.abbr}>
            {r.abbr} — {r.full}
          </li>
        ))}
      </ul>

      {/* Badge hover fill via CSS — framer handles lift/scale */}
      <style>{`
        .report-badge:hover {
          background-color: rgb(47,198,125) !important;
          border-color: rgb(47,198,125) !important;
          box-shadow: 0 8px 24px color-mix(in srgb, rgb(47,198,125) 35%, transparent);
        }
      `}</style>
    </section>
  )
}