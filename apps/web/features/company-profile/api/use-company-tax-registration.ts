"use client"

import { useEffect, useState } from "react"

import { getApiErrorMessage } from "@/core/lib/api-error"
import { useRealtimeRefresh } from "@/services/realtime/use-realtime-refresh"

export type CompanyTaxRegime = "loading" | "unconfigured" | "vat" | "non_vat"

export function useCompanyTaxRegistration() {
	const [revision, setRevision] = useState(0)
	const [regime, setRegime] = useState<CompanyTaxRegime>("loading")
	const [error, setError] = useState<string | null>(null)
	useRealtimeRefresh(() => setRevision(value => value + 1))
	useEffect(() => {
		let active = true
		void fetch("/api/setup/module-records?module=company-profile", { cache: "no-store" })
			.then(async response => {
				if (!response.ok)
					throw new Error(
						getApiErrorMessage(
							await response.json().catch(() => null),
							"Unable to load Business Tax Registration."
						)
					)
				return (await response.json()) as { records?: Array<{ businessTaxRegime?: unknown }> }
			})
			.then(payload => {
				if (!active) return
				const value = String(payload.records?.[0]?.businessTaxRegime ?? "")
					.trim()
					.toLowerCase()
				setRegime(
					["non-vat", "non_vat", "non vat"].includes(value)
						? "non_vat"
						: ["vat", "vat registered", "vat_registered"].includes(value)
							? "vat"
							: "unconfigured"
				)
				setError(null)
			})
			.catch(cause => {
				if (!active) return
				setRegime("unconfigured")
				setError(
					cause instanceof Error ? cause.message : "Unable to load Business Tax Registration."
				)
			})
		return () => {
			active = false
		}
	}, [revision])
	return { regime, error }
}
