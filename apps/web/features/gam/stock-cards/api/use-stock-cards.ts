"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import type { GamRow, GamStatus } from "@/features/gam/components/gam-report-workbench"

type StockCardApiRow = {
	id: number
	stockCardNo: string
	itemCode: string
	itemName: string
	warehouse: string
	receiptQty: string | number
	issueQty: string | number
	balanceQty: string | number
	referenceDoc?: string | null
	transactionDate?: string | null
	status?: string | null
	createdById?: string | null
	updatedAt?: string | null
	createdAt?: string | null
}

function normalizeStatus(value: string | null | undefined): GamStatus {
	if (value === "Submitted") return "Submitted"
	if (value === "Approved") return "Approved"
	if (value === "Closed") return "Closed"
	if (value === "Returned") return "Returned"
	if (value === "Cancelled") return "Cancelled"
	return "Draft"
}

function asString(value: string | number | null | undefined) {
	if (value === null || value === undefined) return ""
	return typeof value === "string" ? value : String(value)
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
	const response = await fetch(url, {
		...init,
		headers: {
			"Content-Type": "application/json",
			...(init?.headers ?? {}),
		},
		cache: "no-store",
	})

	if (!response.ok) {
		let message = `Request failed (${response.status})`
		try {
			const payload = (await response.json()) as { message?: string }
			if (payload.message) {
				message = payload.message
			}
		} catch {
			// noop
		}
		throw new Error(message)
	}

	return (await response.json()) as T
}

export function stockCardApiToGamRow(record: StockCardApiRow): GamRow {
	return {
		id: record.stockCardNo,
		values: {
			itemCode: record.itemCode,
			itemName: record.itemName,
			warehouse: record.warehouse,
			receiptQty: asString(record.receiptQty),
			issueQty: asString(record.issueQty),
			balanceQty: asString(record.balanceQty),
			referenceDoc: record.referenceDoc ?? "",
			transactionDate: record.transactionDate ? record.transactionDate.slice(0, 10) : "",
			stockCardNo: record.stockCardNo,
		},
		status: normalizeStatus(record.status),
		updatedAt: record.updatedAt ?? record.createdAt ?? new Date().toISOString(),
		updatedBy: record.createdById ?? "system.auto",
		tableRows: [
			{
				transactionDate: record.transactionDate ? record.transactionDate.slice(0, 10) : "",
				referenceDoc: record.referenceDoc ?? "",
				receiptQty: asString(record.receiptQty),
				issueQty: asString(record.issueQty),
				balanceQty: asString(record.balanceQty),
			},
		],
	}
}

function buildStockCardNo(itemCode: string) {
	const now = new Date()
	const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}${String(now.getSeconds()).padStart(2, "0")}`
	const sanitizedItemCode = (itemCode || "ITEM").replace(/\s+/g, "-").toUpperCase()
	return `SC-${sanitizedItemCode}-${stamp}`
}

export const stockCardKeys = {
	all: ["stockCards"] as const,
	list: () => [...stockCardKeys.all, "list"] as const,
}

export function useStockCardsQuery() {
	return useQuery({
		queryKey: stockCardKeys.list(),
		queryFn: () => fetchJson<StockCardApiRow[]>("/api/v1/stock-cards"),
	})
}

export function useCreateStockCardMutation() {
	const queryClient = useQueryClient()

	return useMutation({
		mutationFn: async (input: {
			values: Record<string, string>
			status?: GamStatus
		}): Promise<StockCardApiRow> => {
			const itemCode = input.values.itemCode?.trim() || "ITEM"
			return fetchJson<StockCardApiRow>("/api/v1/stock-cards", {
				method: "POST",
				body: JSON.stringify({
					stockCardNo: buildStockCardNo(itemCode),
					itemCode,
					itemName: input.values.itemName ?? "",
					warehouse: input.values.warehouse ?? "",
					receiptQty: input.values.receiptQty ?? "0",
					issueQty: input.values.issueQty ?? "0",
					balanceQty: input.values.balanceQty ?? "0",
					referenceDoc: input.values.referenceDoc ?? null,
					transactionDate: input.values.transactionDate || null,
					status: input.status ?? "Submitted",
				}),
			})
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: stockCardKeys.all })
		},
	})
}

export function useUpdateStockCardMutation() {
	const queryClient = useQueryClient()

	return useMutation({
		mutationFn: async (input: {
			id: number
			values: Record<string, string>
			status?: GamStatus
		}): Promise<StockCardApiRow> => {
			return fetchJson<StockCardApiRow>(`/api/v1/stock-cards/${input.id}`, {
				method: "PATCH",
				body: JSON.stringify({
					itemCode: input.values.itemCode ?? "",
					itemName: input.values.itemName ?? "",
					warehouse: input.values.warehouse ?? "",
					receiptQty: input.values.receiptQty ?? "0",
					issueQty: input.values.issueQty ?? "0",
					balanceQty: input.values.balanceQty ?? "0",
					referenceDoc: input.values.referenceDoc ?? null,
					transactionDate: input.values.transactionDate || null,
					status: input.status,
				}),
			})
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: stockCardKeys.all })
		},
	})
}

export function useDeleteStockCardMutation() {
	const queryClient = useQueryClient()

	return useMutation({
		mutationFn: async (id: number): Promise<void> => {
			await fetchJson(`/api/v1/stock-cards/${id}`, { method: "DELETE" })
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: stockCardKeys.all })
		},
	})
}
