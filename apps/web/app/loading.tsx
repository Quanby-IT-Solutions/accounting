"use client"

import { usePathname } from "next/navigation"

import { WorkspacePageSkeleton } from "@/core/components/loading/workspace-page-skeleton"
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
	return <WorkspacePageSkeleton pathname={pathname} />
}
