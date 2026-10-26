"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { getApiErrorMessage } from "@/core/lib/api-error"

import type { AccountingModuleRecord } from "../accounting-modules"

type SaveRecordInput = {
	id?: string
	updatedAt?: string
	status: string
	[key: string]: string | undefined
}

export function isPersistedAccountingModule(moduleKey: string) {
	return ["schedules", "backup-disaster-recovery", "payroll", "time-sheets"].includes(moduleKey)
}

async function request<T>(moduleKey: string, method: string, body?: unknown): Promise<T> {
	const response = await fetch(`/api/v1/accounting-records/${encodeURIComponent(moduleKey)}`, {
		method,
		cache: "no-store",
		headers: { "Content-Type": "application/json" },
		...(body ? { body: JSON.stringify(body) } : {}),
	})
	const payload = await response.json().catch(() => null)
	if (!response.ok)
		throw new Error(getApiErrorMessage(payload, "Unable to save accounting records."))
	return payload as T
}

export function usePersistedAccountingRecords(moduleKey: string, userId: string | undefined) {
	const enabled = isPersistedAccountingModule(moduleKey)
	const client = useQueryClient()
	const queryKey = ["persisted-accounting-records", moduleKey, userId]
	const query = useQuery({
		queryKey,
		enabled: enabled && Boolean(userId),
		queryFn: () => request<{ records: AccountingModuleRecord[] }>(moduleKey, "GET"),
		retry: false,
	})
	const save = useMutation({
		mutationFn: (input: SaveRecordInput) =>
			request<{ record: AccountingModuleRecord }>(moduleKey, "POST", input),
		onSuccess: result => {
			client.setQueryData<{ records: AccountingModuleRecord[] }>(queryKey, previous => ({
				records: [
					result.record,
					...(previous?.records ?? []).filter(record => record.id !== result.record.id),
				],
			}))
		},
	})
	const remove = useMutation({
		mutationFn: (record: AccountingModuleRecord) =>
			request<{ deleted: boolean }>(moduleKey, "DELETE", {
				id: record.id,
				updatedAt: record.updatedAt,
			}),
		onSuccess: (_, record) => {
			client.setQueryData<{ records: AccountingModuleRecord[] }>(queryKey, previous => ({
				records: (previous?.records ?? []).filter(item => item.id !== record.id),
			}))
		},
	})
	return {
		enabled,
		records: query.data?.records ?? [],
		query,
		save,
		remove,
		busy: save.isPending || remove.isPending,
	}
}
