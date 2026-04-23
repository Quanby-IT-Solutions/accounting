import { cache } from "react"
import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

import { env } from "@/env"

/**
 * Merge class names into a single string
 * @param inputs - The class names to merge
 * @returns The merged class name
 */
export function cn(...inputs: ClassValue[]) {
	return twMerge(clsx(inputs))
}

function getRuntimeApiBase() {
	if (typeof window !== "undefined") {
		return env.NEXT_PUBLIC_API_BASE_URL
	}

	return env.API_BASE_URL ?? env.BACKEND_URL ?? env.NEXT_PUBLIC_API_BASE_URL
}

function getRuntimeApiVersion() {
	if (typeof window !== "undefined") {
		return env.NEXT_PUBLIC_API_VERSION
	}

	return env.API_VERSION ?? env.NEXT_PUBLIC_API_VERSION
}

function normalizeApiBase(rawBase: string) {
	const base = rawBase.replace(/\/+$/, "")

	if (/\/api\/v\d+$/i.test(base)) {
		return base.replace(/\/v\d+$/i, "")
	}

	if (/\/api$/i.test(base)) {
		return base
	}

	return `${base}/api`
}

/**
 * Get the application URL
 * @returns The application URL
 */
export const getAppUrl = cache(() => {
	return env.NEXT_PUBLIC_APP_URL
})

/**
 * Get the API base URL without a version prefix.
 * @returns The API base URL
 */
export const getApiBaseUrl = cache(() => {
	return normalizeApiBase(getRuntimeApiBase())
})

/**
 * Get the API URL
 * @returns The API URL
 */
export const getApiUrl = cache(() => {
	const rawBase = getRuntimeApiBase().replace(/\/+$/, "")

	if (/\/api\/v\d+$/i.test(rawBase)) {
		return rawBase
	}

	const version = getRuntimeApiVersion().replace(/^\/+|\/+$/g, "")
	return `${normalizeApiBase(rawBase)}/${version}`
})

/**
 * Get the initials of a name
 * @param name - The name to get the initials of
 * @returns The initials of the name
 */
export function getInitials(name: string) {
	const parts = name.trim().split(/\s+/).filter(Boolean)

	if (parts.length === 0) return ""
	if (parts.length === 1) return parts[0]?.slice(0, 2).toUpperCase() ?? ""

	return `${parts[0]?.[0]}${parts[parts.length - 1]?.[0]}`.toUpperCase() ?? ""
}
