"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

const IAR_BASE_URL = "/api/proxy/v1/inspection-and-acceptance-reports"

export type InspectionAndAcceptanceReportRecord = {
	id: number
	iarNo: string
	purchaseRequestId: number | null
	purchaseRequestRef?: string
	poNo: string
	supplier: string
	deliveryDate: string | null
	itemName: string
	acceptedQty: string
	rejectedQty: string
	inspectionRemarks: string | null
	status: string
	batchNo?: string
	manufacturingDate?: string | null
	expiryDate?: string | null
	warehouseLocation?: string
	items?: Array<{
		stockNo: string
		description: string
		unit: string
		quantity: string
		unitCost: string
		totalAmount: string
		remarks?: string
	}>
	createdAt: string
	updatedAt: string
}

export type InspectionAndAcceptanceReportPayload = {
	iarNo: string
	purchaseRequestRef?: string
	poNo: string
	supplier: string
	deliveryDate?: string
	itemName: string
	acceptedQty: string
	rejectedQty: string
	inspectionRemarks?: string
	status?: string
	batchNo?: string
	manufacturingDate?: string
	expiryDate?: string
	warehouseLocation?: string
	items?: Array<{
		stockNo?: string
		description: string
		unit?: string
		quantity?: string
		unitCost?: string
		totalAmount?: string
		remarks?: string
	}>
}

const iarKeys = {
	all: ["inspection-and-acceptance-reports"] as const,
	list: () => [...iarKeys.all, "list"] as const,
}

async function ensureOk<T>(response: Response): Promise<T> {
	if (!response.ok) {
		const text = await response.text()
		let message = text || "Request failed"
		try {
			const json = JSON.parse(text) as Record<string, unknown>
			// NestJS HttpExceptionFilter format: { error: { message: "..." } }
			const errorObj = json.error as Record<string, unknown> | undefined
			if (typeof errorObj?.message === "string") message = errorObj.message
			else if (typeof json.message === "string") message = json.message
			else if (typeof json.error === "string") message = json.error
		} catch {
			// not JSON — keep raw text
		}
		throw new Error(message)
	}
	return response.json() as Promise<T>
}

function toReadableError(error: unknown, action: string): Error {
	if (error instanceof Error) {
		if (error.message === "Failed to fetch") {
			return new Error(
				`${action} failed: unable to reach API proxy (${IAR_BASE_URL}). Check web/backend servers and env API URL settings.`
			)
		}
		return error
	}
	return new Error(`${action} failed due to an unknown network error.`)
}

export function useInspectionAndAcceptanceReportsQuery() {
	return useQuery({
		queryKey: iarKeys.list(),
		queryFn: async () => {
			try {
				const response = await fetch(IAR_BASE_URL, {
					cache: "no-store",
					credentials: "include",
				})
				return ensureOk<InspectionAndAcceptanceReportRecord[]>(response)
			} catch (error) {
				throw toReadableError(error, "Load IAR")
			}
		},
	})
}

export function useCreateInspectionAndAcceptanceReportMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async (payload: InspectionAndAcceptanceReportPayload) => {
			try {
				const response = await fetch(IAR_BASE_URL, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(payload),
					credentials: "include",
				})
				return ensureOk<InspectionAndAcceptanceReportRecord>(response)
			} catch (error) {
				throw toReadableError(error, "Create IAR")
			}
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: iarKeys.all })
		},
	})
}

export function useUpdateInspectionAndAcceptanceReportMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async ({
			id,
			payload,
		}: {
			id: number
			payload: Partial<InspectionAndAcceptanceReportPayload>
		}) => {
			try {
				const response = await fetch(`${IAR_BASE_URL}/${id}`, {
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(payload),
					credentials: "include",
				})
				return ensureOk<InspectionAndAcceptanceReportRecord>(response)
			} catch (error) {
				throw toReadableError(error, "Update IAR")
			}
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: iarKeys.all })
		},
	})
}

export function useDeleteInspectionAndAcceptanceReportMutation() {
	const queryClient = useQueryClient()
	return useMutation({
		mutationFn: async (id: number) => {
			try {
				const response = await fetch(`${IAR_BASE_URL}/${id}`, {
					method: "DELETE",
					credentials: "include",
				})
				return ensureOk<{ ok: boolean; id: number }>(response)
			} catch (error) {
				throw toReadableError(error, "Delete IAR")
			}
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: iarKeys.all })
		},
	})
}
