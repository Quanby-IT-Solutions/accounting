"use client"

import { useEffect, useState } from "react"
import { skipToken, useQuery } from "@tanstack/react-query"

import { orpc } from "@/services/orpc/client"
import type { V1Inputs } from "@/services/orpc/contract-types"

type PreviewInput = V1Inputs["salesInvoices"]["previewTotals"]

export function useInvoiceLocalSalesPreview(input: PreviewInput | null) {
	const key = input ? JSON.stringify(input) : null
	const [debouncedKey, setDebouncedKey] = useState<string | null>(null)

	useEffect(() => {
		if (!key) return
		const timer = window.setTimeout(() => setDebouncedKey(key), 300)
		return () => window.clearTimeout(timer)
	}, [key])

	return useQuery(
		orpc.salesInvoices.previewTotals.queryOptions({
			input: input && debouncedKey === key ? input : skipToken,
			retry: false,
			gcTime: 0,
			refetchOnWindowFocus: false,
		})
	)
}
