import {
  Package01Icon,
  Task01Icon,
  FileEditIcon,
  UserMultiple02Icon,
  BarChartIcon,
  ShieldCheck,
  Login01Icon,
  FileCheck,
} from "@hugeicons/core-free-icons"
import type { IconSvgElement } from "@hugeicons/react"

// ─── Shared icon type (mirrors NavMainItem pattern) ───────────────────────────
export type LandingIcon = IconSvgElement

// ─── Hero ────────────────────────────────────────────────────────────────────
export interface LandingHeroContent {
  badge: string
  title: string
  titleHighlight: string
  subtitle: string
  ctaPrimary: string
  ctaSecondary: string
  floatingBadge: string
}

export const LANDING_HERO: LandingHeroContent = {
  badge: "Quanby POS + Accounting",
  title: "BIR-Compliant POS and Accounting for ",
  titleHighlight: "Philippine Businesses",
  subtitle:
    "A cloud platform for sales invoices, official receipts, X/Z readings, VAT reports, books of accounts, and financial statements.",
  ctaPrimary: "Get Started",
  ctaSecondary: "Learn More",
  floatingBadge: "BIR-ready workflows",
}

// ─── Features ────────────────────────────────────────────────────────────────
export interface LandingFeatureContent {
  icon: LandingIcon
  title: string
  desc: string
}

export const LANDING_FEATURES: LandingFeatureContent[] = [
  {
    icon: Package01Icon,
    title: "Property Tracking",
    desc: "Monitor all government-owned assets with real-time inventory logs and accountability records.",
  },
  {
    icon: Task01Icon,
    title: "Supply Management",
    desc: "Track supplies from procurement to distribution with GAM-compliant requisition workflows.",
  },
  {
    icon: FileEditIcon,
    title: "Report Generation",
    desc: "Generate COA-prescribed reports in PDF and XLSX formats ready for audit submission.",
  },
  {
    icon: UserMultiple02Icon,
    title: "Role-Based Access",
    desc: "Secure multi-level access with department-level permissions and audit trails.",
  },
  {
    icon: BarChartIcon,
    title: "Analytics Dashboard",
    desc: "Visual insights into inventory levels, consumption trends, and procurement patterns.",
  },
  {
    icon: ShieldCheck,
    title: "COA Compliance",
    desc: "Built around COA Circular 2022-004 and GAM Volume II requirements from day one.",
  },
]

// ─── Reports Marquee ─────────────────────────────────────────────────────────
export const LANDING_REPORTS: string[] = [
  "PR", "RIS", "IAR", "ICS", "PAR", "RSMI", "WMR", "RLSDDP",
  "PTR", "IIRUP", "PPELC", "RPCI", "RPCPPE", "ITR", "RegSPI", "RSPI", "RPCSP",
]

// ─── How It Works ────────────────────────────────────────────────────────────
export interface LandingStepContent {
  num: string
  icon: LandingIcon
  title: string
  desc: string
}

export const LANDING_STEPS: LandingStepContent[] = [
  {
    num: "01",
    icon: Login01Icon,
    title: "Log In with Your Credentials",
    desc: "Access the system using your department-issued account with role-based permissions.",
  },
  {
    num: "02",
    icon: Task01Icon,
    title: "Create & Manage Records",
    desc: "Input property, supply, and procurement data aligned to GAM-prescribed formats.",
  },
  {
    num: "03",
    icon: FileCheck,
    title: "Generate COA-Compliant Reports",
    desc: "Export reports as PDF or XLSX, ready for submission and audit review.",
  },
]
