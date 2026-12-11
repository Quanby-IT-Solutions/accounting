"use client"

import { usePathname } from "next/navigation"

import { InvoiceLogoLoader } from "@/core/components/loading/invoice-logo-loader"
import { AuthRouteSkeleton } from "@/features/auth/components/auth-route-skeleton"
import { LandingPageSkeleton } from "@/features/landing/components/landing-page-skeleton"

const authRoutes = new Set([
	"/login",
	"/register",
	"/reset-password",
	"/force-password-change",
	"/session",
])

export default function Loading() {
	const pathname = usePathname()
	if (pathname === "/") return <LandingPageSkeleton />
	if (authRoutes.has(pathname)) return <AuthRouteSkeleton />
	return <InvoiceLogoLoader />
}
