import type { ReactNode } from "react"
import type { Metadata } from "next"

import { MarketingFrame } from "@/features/landing/components/marketing-frame"

import "@/features/landing/components/marketing.css"

export const metadata: Metadata = { manifest: "/marketing.webmanifest" }

export default function MarketingLayout({ children }: { children: ReactNode }) {
	return <MarketingFrame>{children}</MarketingFrame>
}
