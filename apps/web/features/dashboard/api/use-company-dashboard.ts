"use client"

import { useQuery } from "@tanstack/react-query"

import { getApiErrorMessage } from "@/core/lib/api-error"
import { authClient } from "@/services/better-auth/auth-client"

type InvoiceSummary = {
	id: number
	invoice: string
	customer: string
	amount: number
	balance: number
	status: string
}
export type CompanyDashboard = {
	companyId: string | null
	totalSales: number
	outstandingBalance: number
	activeClients: number
	newClients: number
	clientsWithBalance: number
	hasTemplate: boolean
	chart: Array<{ month: string; sales: number; collections: number }>
	recentSales: InvoiceSummary[]
	outstandingInvoices: InvoiceSummary[]
	generatedAt: string
}
export function useCompanyDashboard() {
	const { data: session } = authClient.useSession()
	return useQuery({
		queryKey: ["company-dashboard", session?.user?.id],
		enabled: Boolean(session?.user?.id),
		staleTime: 0,
		refetchInterval: 30_000,
		queryFn: async () => {
			const [response, setupResponse] = await Promise.all([
				fetch("/api/accounting/dashboard", { cache: "no-store" }),
				fetch("/api/v1/setup/state", { cache: "no-store" }),
			])
			const failed = !response.ok ? response : !setupResponse.ok ? setupResponse : null
			if (failed)
				throw new Error(
					getApiErrorMessage(
						await failed.json().catch(() => null),
						"Unable to load your company dashboard."
					)
				)
			const data = (await response.json()) as CompanyDashboard
			const setup = await setupResponse.json()
			const requirements = setup.requirements ?? setup.completion?.requirements ?? {}
			const setupCompleted = [
				requirements.companyProfile,
				requirements.chartOfAccounts,
				requirements.taxConfiguration,
				data.hasTemplate,
				requirements.openingTrialBalance,
			].filter(Boolean).length
			return { ...data, setupCompleted }
		},
	})
}
