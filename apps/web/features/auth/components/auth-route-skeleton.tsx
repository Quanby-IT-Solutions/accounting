"use client"

import { usePathname } from "next/navigation"

import { AuthPageSkeleton, PasswordPageSkeleton, SessionPageSkeleton } from "./auth-page-skeleton"

export function AuthRouteSkeleton() {
	const pathname = usePathname()
	if (pathname === "/reset-password") return <PasswordPageSkeleton />
	if (pathname === "/force-password-change") return <PasswordPageSkeleton forced />
	if (pathname === "/session") return <SessionPageSkeleton />
	return <AuthPageSkeleton mode={pathname === "/register" ? "register" : "login"} />
}
